import { useState, useEffect, useCallback, useMemo } from 'react';
import { UserProfile } from '../types';
import { VersionedData } from '../data/migrations';

const DISCOVERY_DOCS = ["https://www.googleapis.com/discovery/v1/apis/drive/v3/rest"];
const SCOPES = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/userinfo.email';
const FOLDER_NAME = 'QuizMaster App Data';
const FILE_NAME = 'quizmaster_data.json';

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

const loadScripts = (): Promise<[void, void]> => {
    const gapiPromise = new Promise<void>((resolve, reject) => {
        if (window.gapi) return resolve();
        const script = document.createElement('script');
        script.src = 'https://apis.google.com/js/api.js';
        script.async = true;
        script.defer = true;
        script.onload = () => resolve();
        script.onerror = (err) => reject(new Error(`Failed to load GAPI script: ${err}`));
        document.body.appendChild(script);
    });

    const gsiPromise = new Promise<void>((resolve, reject) => {
        if (window.google) return resolve();
        const script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.defer = true;
        script.onload = () => resolve();
        script.onerror = (err) => reject(new Error(`Failed to load GSI script: ${err}`));
        document.body.appendChild(script);
    });
    return Promise.all([gapiPromise, gsiPromise]);
};


export const useGoogleSync = () => {
    const [isGapiReady, setIsGapiReady] = useState(false);
    const [isLoggedIn, setIsLoggedIn] = useState(false);
    const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
    const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
    const [fileId, setFileId] = useState<string | null>(null);
    const [isEnabled, setIsEnabled] = useState(false);
    const [googleClientId, setGoogleClientId] = useState<string | null>(null);
    const [initError, setInitError] = useState<string | null>(null);

    const [tokenClient, setTokenClient] = useState<any>(null);
    const [accessToken, setAccessToken] = useState<string | null>(null);
    const [retryCounter, setRetryCounter] = useState(0);

    const isReady = useMemo(() => isGapiReady, [isGapiReady]);
    
    const findOrCreateFolder = useCallback(async (): Promise<string | null> => {
        try {
            const response = await window.gapi.client.drive.files.list({
                q: `mimeType='application/vnd.google-apps.folder' and name='${FOLDER_NAME}' and trashed=false`,
                spaces: 'drive',
                fields: 'files(id, name)',
            });
            if (response.result.files && response.result.files.length > 0) {
                return response.result.files[0].id;
            } else {
                const folderMetadata = { name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' };
                const createResponse = await window.gapi.client.drive.files.create({ resource: folderMetadata, fields: 'id' });
                return createResponse.result.id;
            }
        } catch (error) { console.error('Error finding/creating folder:', error); return null; }
    }, []);

    const findFileInFolder = useCallback(async (folderId: string): Promise<string | null> => {
        try {
             const response = await window.gapi.client.drive.files.list({
                q: `'${folderId}' in parents and name='${FILE_NAME}' and trashed=false`,
                spaces: 'drive',
                fields: 'files(id)',
             });
             return response.result.files && response.result.files.length > 0 ? response.result.files[0].id : null;
        } catch (error) { console.error('Error finding file:', error); return null; }
    }, []);

    useEffect(() => {
        const storedId = localStorage.getItem('google_client_id');
        if (storedId) {
            setGoogleClientId(storedId);
            setIsEnabled(true);
        } else {
            setIsGapiReady(true); // Allow UI to show "Configure" button
        }
    }, []);
    
    useEffect(() => {
        if (!isEnabled || !googleClientId) return;

        const initialize = async () => {
            try {
                await loadScripts();

                await new Promise<void>((resolve) => window.gapi.load('client', resolve));
                
                await window.gapi.client.init({
                    discoveryDocs: DISCOVERY_DOCS,
                });
                
                const client = window.google.accounts.oauth2.initTokenClient({
                    client_id: googleClientId,
                    scope: SCOPES,
                    callback: async (tokenResponse: any) => {
                        if (tokenResponse.error) {
                            console.error('Token error:', tokenResponse.error, tokenResponse.error_description);
                            let errorMessage = `Lỗi xác thực: ${tokenResponse.error_description || tokenResponse.error}`;
                            if (tokenResponse.error === 'invalid_request') {
                                errorMessage = 'Lỗi cấu hình (invalid_request). Vui lòng kiểm tra lại cài đặt Client ID trên Google Cloud Console theo hướng dẫn.';
                            } else if (tokenResponse.error === 'popup_closed_by_user') {
                                 errorMessage = 'Cửa sổ đăng nhập đã bị đóng.';
                            }
                            setInitError(errorMessage);
                            setSyncStatus('error');
                            return;
                        }
                        
                        setAccessToken(tokenResponse.access_token);
                        window.gapi.client.setToken(tokenResponse);
                        setIsLoggedIn(true);
                        setSyncStatus('idle');

                        try {
                             const response = await window.gapi.client.request({'path': 'https://www.googleapis.com/oauth2/v3/userinfo'});
                            const profile = response.result;
                            setUserProfile({
                                name: profile.name,
                                email: profile.email,
                                picture: profile.picture,
                            });
                        } catch (profileError) {
                            console.error("Error fetching user profile:", profileError);
                        }

                        const folderId = await findOrCreateFolder();
                        if (folderId) {
                            const foundFileId = await findFileInFolder(folderId);
                            setFileId(foundFileId);
                        }
                    },
                });
                setTokenClient(client);
                setIsGapiReady(true);
                setInitError(null);
            } catch (err: any) {
                console.error("Initialization error:", err);
                setInitError(err.message || "Lỗi khởi tạo dịch vụ Google.");
            }
        };

        initialize();

    }, [isEnabled, googleClientId, findOrCreateFolder, findFileInFolder, retryCounter]);

    const retryInit = useCallback(() => {
        setInitError(null);
        setIsGapiReady(false);
        setRetryCounter(c => c + 1);
    }, []);
    
    const downloadData = useCallback(async (): Promise<VersionedData | null> => {
        if (!fileId) return null;
        setSyncStatus('syncing');
        try {
            const response = await window.gapi.client.drive.files.get({ fileId, alt: 'media' });
            setSyncStatus('synced');
            return JSON.parse(response.body);
        } catch (error) { console.error('Error downloading data:', error); setSyncStatus('error'); return null; }
    }, [fileId]);

    const uploadData = useCallback(async (data: VersionedData) => {
        if (!isGapiReady || !isLoggedIn) return;
        setSyncStatus('syncing');
        
        const content = JSON.stringify(data, null, 2);
        const blob = new Blob([content], { type: 'application/json' });
        
        try {
            let currentFileId = fileId;
            if (!currentFileId) {
                const folderId = await findOrCreateFolder();
                if (!folderId) throw new Error("Could not get folder.");
                const foundFileId = await findFileInFolder(folderId);
                 if (foundFileId) {
                    setFileId(foundFileId);
                    currentFileId = foundFileId;
                }
            }

            if (currentFileId) {
                 await window.gapi.client.request({
                    path: `/upload/drive/v3/files/${currentFileId}`,
                    method: 'PATCH',
                    params: { uploadType: 'media' },
                    body: blob,
                });
            } else {
                const folderId = await findOrCreateFolder();
                if (!folderId) throw new Error("Could not create app folder.");

                const metadata = { name: FILE_NAME, parents: [folderId] };
                const form = new FormData();
                form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
                form.append('file', blob);
                
                const response = await window.gapi.client.request({
                    path: '/upload/drive/v3/files',
                    method: 'POST',
                    params: { uploadType: 'multipart' },
                    body: form,
                });
                setFileId(response.result.id);
            }
            setSyncStatus('synced');
        } catch (error) { console.error('Error uploading data:', error); setSyncStatus('error'); }
    }, [isGapiReady, isLoggedIn, fileId, findOrCreateFolder, findFileInFolder]);

    const login = useCallback(async () => {
        if (initError) {
            retryInit();
            return;
        }
        if (!isEnabled) {
            alert("Tính năng đồng bộ hóa chưa được cấu hình. Vui lòng vào Hồ sơ để cấu hình Google Client ID.");
            return;
        }
        if (!tokenClient) {
            alert('Dịch vụ Google chưa sẵn sàng, vui lòng thử lại sau giây lát.');
            return;
        }
        tokenClient.requestAccessToken();
    }, [isEnabled, tokenClient, initError, retryInit]);

    const logout = useCallback(() => {
        if (accessToken && window.google && window.google.accounts && window.google.accounts.oauth2) {
            window.google.accounts.oauth2.revoke(accessToken, () => {
                console.log('Access token revoked.');
            });
        }
        if (window.gapi && window.gapi.client) {
            window.gapi.client.setToken(null);
        }
        setAccessToken(null);
        setIsLoggedIn(false);
        setUserProfile(null);
        setFileId(null);
        setSyncStatus('idle');
    }, [accessToken]);

    return { isEnabled, isLoggedIn, userProfile, syncStatus, isReady, login, logout, downloadData, uploadData, initError, retryInit };
};
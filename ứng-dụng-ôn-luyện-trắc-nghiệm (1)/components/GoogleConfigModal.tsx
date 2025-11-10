import React, { useState } from 'react';
import { ClipboardCopyIcon, CheckCircleIcon, ExternalLinkIcon } from './Icons';

interface GoogleConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (clientId: string) => void;
}

const CopyButton: React.FC<{ textToCopy: string }> = ({ textToCopy }) => {
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    navigator.clipboard.writeText(textToCopy).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };
  return (
    <button onClick={handleCopy} className="flex items-center gap-1 text-xs bg-gray-600 hover:bg-gray-500 px-2 py-1 rounded-md ml-2">
      {copied ? <CheckCircleIcon className="h-4 w-4 text-green-400" /> : <ClipboardCopyIcon className="h-4 w-4" />}
      {copied ? 'Đã chép!' : 'Chép'}
    </button>
  );
};

const GoogleConfigModal: React.FC<GoogleConfigModalProps> = ({ isOpen, onClose, onSave }) => {
  const [clientId, setClientId] = useState('');

  if (!isOpen) return null;

  const handleSave = () => {
    onSave(clientId);
  };

  const origin = window.location.origin;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-800 rounded-lg p-6 w-full max-w-3xl shadow-xl space-y-4 max-h-[90vh] flex flex-col">
        <h3 className="text-2xl font-bold text-indigo-400">Hướng dẫn Cấu hình Chi tiết (Khắc phục lỗi)</h3>
        <div className="text-sm text-gray-300 space-y-4 flex-grow overflow-y-auto pr-4 -mr-4">
          <p className="p-3 bg-yellow-900/50 border border-yellow-700 text-yellow-200 rounded-md">
            Lỗi `invalid_request` hoặc `access_blocked` hầu như luôn xảy ra do cấu hình sai trên Google Cloud. Vui lòng làm theo **chính xác từng bước** dưới đây. **Thứ tự thực hiện là rất quan trọng.**
          </p>
          
          {/* PART A */}
          <fieldset className="border-2 border-dashed border-yellow-600 p-4 rounded-lg space-y-3">
            <legend className="px-2 font-bold text-lg text-yellow-400">Phần A: Cấu hình Màn hình đồng ý (Bước quan trọng nhất)</legend>
            <p>Bạn phải làm phần này <strong>TRƯỚC KHI</strong> tạo Client ID.</p>
            
            <div>
                <h4 className="font-semibold text-lg flex items-center gap-2">
                    <span className="bg-gray-600 text-white rounded-full h-6 w-6 flex items-center justify-center font-mono text-sm">1</span>
                    Mở trang "Màn hình đồng ý OAuth"
                </h4>
                <p className="pl-8 mt-1">
                    Truy cập trang{' '}
                    <a href="https://console.cloud.google.com/apis/credentials/consent" target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline font-semibold">
                        OAuth consent screen <ExternalLinkIcon className="inline-block ml-1 h-5 w-5" />
                    </a>.
                </p>
            </div>
            
            <div>
                <h4 className="font-semibold text-lg flex items-center gap-2">
                    <span className="bg-gray-600 text-white rounded-full h-6 w-6 flex items-center justify-center font-mono text-sm">2</span>
                    Chọn loại và điền thông tin
                </h4>
                <ul className="list-disc list-inside pl-8 mt-1 space-y-1 text-gray-400">
                    <li>Chọn loại người dùng là <strong>"External"</strong> (Bên ngoài) và nhấp "Create".</li>
                    <li>Điền tên ứng dụng (ví dụ: "Ứng dụng Ôn Luyện") và email của bạn. Các mục khác có thể bỏ qua.</li>
                    <li>Trong các bước tiếp theo (Scopes, Optional info), bạn chỉ cần nhấp "Save and Continue" để bỏ qua.</li>
                </ul>
            </div>

            <div>
                <h4 className="font-semibold text-lg flex items-center gap-2">
                    <span className="bg-gray-600 text-white rounded-full h-6 w-6 flex items-center justify-center font-mono text-sm">3</span>
                    Thêm "Test users" (Người dùng thử)
                </h4>
                <div className="pl-8 mt-1">
                    <p className="text-gray-400">Ở bước "Test users", bạn sẽ thấy nút <strong>"+ ADD USERS"</strong>. Đây là bước bạn đã bỏ lỡ:</p>
                    <div className="bg-red-900/50 border border-red-700 text-red-200 p-3 rounded-md my-2 text-base">
                        <strong>BẮT BUỘC:</strong> Nhấp vào <strong>"+ ADD USERS"</strong> và nhập chính xác địa chỉ email Google mà bạn sẽ dùng để đăng nhập vào ứng dụng này.
                        <p className="mt-1 text-sm">Nếu bỏ qua bước này, Google sẽ chặn quyền truy cập và báo lỗi.</p>
                    </div>
                    <li>Sau khi thêm email, nhấp "Save and Continue", sau đó quay lại trang chính.</li>
                </div>
            </div>
          </fieldset>

          {/* PART B */}
          <fieldset className="border-2 border-dashed border-gray-600 p-4 rounded-lg space-y-3">
             <legend className="px-2 font-bold text-lg text-gray-300">Phần B: Tạo và Cấu hình Client ID</legend>
            
            <div>
                <h4 className="font-semibold text-lg flex items-center gap-2">
                    <span className="bg-gray-600 text-white rounded-full h-6 w-6 flex items-center justify-center font-mono text-sm">4</span>
                    Mở trang "Credentials"
                </h4>
                 <p className="pl-8 mt-1">
                    Bây giờ, hãy vào trang{' '}
                    <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline font-semibold">
                        Credentials <ExternalLinkIcon className="inline-block ml-1 h-5 w-5" />
                    </a>.
                </p>
            </div>
            
            <div>
                <h4 className="font-semibold text-lg flex items-center gap-2">
                    <span className="bg-gray-600 text-white rounded-full h-6 w-6 flex items-center justify-center font-mono text-sm">5</span>
                    Tạo Client ID mới
                </h4>
                <ul className="list-disc list-inside pl-8 mt-1 space-y-1 text-gray-400">
                    <li>Nhấp vào <strong>"+ CREATE CREDENTIALS"</strong> ở phía trên và chọn <strong>"OAuth client ID"</strong>.</li>
                    <li>Trong mục "Application type", chọn <strong>"Web application"</strong>.</li>
                    <li>Đặt một tên bất kỳ (ví dụ: "Client Web cho App Ôn Luyện").</li>
                </ul>
            </div>

            <div>
                <h4 className="font-semibold text-lg flex items-center gap-2">
                    <span className="bg-gray-600 text-white rounded-full h-6 w-6 flex items-center justify-center font-mono text-sm">6</span>
                    Thêm các URI được cho phép
                </h4>
                 <div className="pl-8 mt-1 space-y-3">
                    <p>Đây là bước cần sự chính xác tuyệt đối. Sao chép và dán giá trị bên dưới vào <strong>CẢ HAI MỤC</strong> trên Google Cloud:</p>
                    <div className="space-y-2">
                        <p className="font-semibold">a. Trong mục <strong className="text-green-400">"Authorized JavaScript origins"</strong>, nhấp "+ ADD URI" và dán:</p>
                        <div className="flex items-center gap-2">
                            <code className="bg-gray-700 p-2 rounded text-xs block select-all flex-grow font-mono">{origin}</code>
                            <CopyButton textToCopy={origin} />
                        </div>
                    </div>
                    <div className="space-y-2">
                        <p className="font-semibold">b. Trong mục <strong className="text-green-400">"Authorized redirect URIs"</strong>, nhấp "+ ADD URI" và dán <strong>cùng giá trị đó</strong>:</p>
                        <div className="flex items-center gap-2">
                            <code className="bg-gray-700 p-2 rounded text-xs block select-all flex-grow font-mono">{origin}</code>
                            <CopyButton textToCopy={origin} />
                        </div>
                    </div>
                 </div>
            </div>
             <div>
                <h4 className="font-semibold text-lg flex items-center gap-2">
                    <span className="bg-gray-600 text-white rounded-full h-6 w-6 flex items-center justify-center font-mono text-sm">7</span>
                    Sao chép Client ID
                </h4>
                <p className="pl-8 mt-1 text-gray-400">Nhấp <strong>"CREATE"</strong>. Một cửa sổ sẽ hiện ra với "Your Client ID". Hãy sao chép giá trị đó.</p>
            </div>
          </fieldset>

           {/* PART C */}
           <fieldset className="border-2 border-dashed border-blue-600 p-4 rounded-lg space-y-3">
             <legend className="px-2 font-bold text-lg text-blue-400">Phần C: Lưu vào Ứng dụng</legend>
             <div>
                <h4 className="font-semibold text-lg flex items-center gap-2">
                    <span className="bg-gray-600 text-white rounded-full h-6 w-6 flex items-center justify-center font-mono text-sm">8</span>
                    Dán Client ID của bạn vào đây
                </h4>
                 <input
                    id="clientIdInput"
                    type="text"
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    placeholder="...apps.googleusercontent.com"
                    className="w-full bg-gray-700 border border-gray-600 rounded-md px-3 py-2 text-gray-200 mt-2"
                    autoFocus
                />
             </div>
           </fieldset>
        </div>
        <div className="flex justify-end gap-2 pt-4 border-t border-gray-700">
          <button onClick={onClose} className="bg-gray-600 hover:bg-gray-700 text-white py-2 px-4 rounded-md">
            Để sau
          </button>
          <button onClick={handleSave} className="bg-indigo-600 hover:bg-indigo-700 text-white py-2 px-4 rounded-md">
            Lưu và Tải lại
          </button>
        </div>
      </div>
    </div>
  );
};

export default GoogleConfigModal;
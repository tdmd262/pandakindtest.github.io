import React, { useState, useEffect } from 'react';
import { View, UserProfile } from '../types';
import { BookOpenIcon, PlusCircleIcon, ClipboardListIcon, UserIcon, InstallIcon, CollectionIcon, PencilIcon, MenuIcon, XIcon } from './Icons';

interface HeaderProps {
  setView: (view: View) => void;
  currentView: View;
  isLoggedIn: boolean;
  userProfile: UserProfile | null;
  onLogin: () => void;
  onLogout: () => void;
  syncEnabled: boolean;
  isReady: boolean;
  initError: string | null;
  onRetryInit: () => void;
}

const Header: React.FC<HeaderProps> = ({ setView, currentView, isLoggedIn, userProfile, onLogin, onLogout, syncEnabled, isReady, initError, onRetryInit }) => {
  const navItems = [
    { id: 'practice', label: 'Luyện tập & Đề thi', icon: <BookOpenIcon /> },
    { id: 'add_questions', label: 'Nhập câu hỏi', icon: <PlusCircleIcon /> },
    { id: 'question_bank', label: 'Ngân hàng câu hỏi', icon: <ClipboardListIcon /> },
    { id: 'anki', label: 'Anki', icon: <CollectionIcon /> },
    { id: 'create_exam', label: 'Tạo đề thi', icon: <PencilIcon className="h-5 w-5" /> },
    { id: 'profile', label: 'Hồ sơ', icon: <UserIcon /> },
  ];

  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallClick = () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    installPrompt.userChoice.then(() => {
      setInstallPrompt(null);
    });
  };

  const activeClasses = 'bg-indigo-600 text-white';
  const inactiveClasses = 'text-gray-300 hover:bg-gray-700 hover:text-white';
  
  const renderLoginButton = () => {
    if (initError) {
      return (
        <div className="flex flex-col items-end">
            <button
                onClick={onRetryInit}
                className="bg-yellow-600 hover:bg-yellow-700 text-white font-bold py-2 px-4 rounded-md text-sm"
            >
                Thử lại
            </button>
            <p className="text-xs text-red-400 mt-1">{initError}</p>
        </div>
      );
    }
    
    return (
        <button
            onClick={onLogin}
            className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded-md text-sm disabled:bg-gray-500 disabled:cursor-wait"
            disabled={!isReady}
        >
            {isReady ? 'Đăng nhập với Google' : 'Đang tải...'}
        </button>
    );
  };

  return (
    <>
      <header className="bg-gray-800 shadow-md">
        <nav className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center">
              <button
                onClick={() => setIsMenuOpen(true)}
                className="p-2 rounded-md text-gray-400 hover:text-white hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-white"
                aria-label="Mở menu"
              >
                <MenuIcon />
              </button>
              <span className="font-bold text-xl text-white ml-3">QuizMaster</span>
            </div>
            <div className="flex items-center">
              <div className="ml-4 flex items-center md:ml-6">
                {installPrompt && (
                  <button
                    onClick={handleInstallClick}
                    className="mr-4 bg-teal-600 hover:bg-teal-700 text-white font-bold py-2 px-3 rounded-md text-sm flex items-center gap-2"
                    title="Cài đặt ứng dụng"
                  >
                    <InstallIcon />
                    <span className="hidden lg:inline">Cài đặt</span>
                  </button>
                )}
                {syncEnabled && (
                    <>
                        {isLoggedIn && userProfile ? (
                            <div className="relative group">
                                <button className="flex items-center gap-2 text-white p-1 rounded-full hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-gray-800 focus:ring-white">
                                    <img className="h-8 w-8 rounded-full" src={userProfile.picture} alt={userProfile.name} />
                                </button>
                                <div className="origin-top-right absolute right-0 mt-2 w-56 rounded-md shadow-lg py-1 bg-white ring-1 ring-black ring-opacity-5 opacity-0 group-hover:opacity-100 transition-opacity invisible group-hover:visible z-10">
                                   <div className="px-4 py-3">
                                       <p className="text-sm text-gray-900">{userProfile.name}</p>
                                       <p className="text-sm text-gray-500 truncate">{userProfile.email}</p>
                                   </div>
                                   <div className="border-t border-gray-200"></div>
                                   <button onClick={onLogout} className="block w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-100">
                                       Đăng xuất
                                   </button>
                                </div>
                            </div>
                        ) : (
                            renderLoginButton()
                        )}
                    </>
                )}
             </div>
            </div>
          </div>
        </nav>
      </header>

      {/* Slide-out Menu */}
      <div role="dialog" aria-modal="true" aria-labelledby="menu-title" className={`fixed inset-0 z-50 ${isMenuOpen ? 'visible' : 'invisible'}`}>
          {/* Backdrop */}
          <div
              className={`absolute inset-0 bg-black bg-opacity-50 transition-opacity duration-300 ${isMenuOpen ? 'opacity-100' : 'opacity-0'}`}
              onClick={() => setIsMenuOpen(false)}
              aria-hidden="true"
          ></div>
          
          {/* Menu Panel */}
          <div className={`relative w-72 max-w-[80vw] h-full bg-gray-800 shadow-xl flex flex-col transform transition-transform ease-in-out duration-300 ${isMenuOpen ? 'translate-x-0' : '-translate-x-full'}`}>
              <div className="flex items-center justify-between p-4 border-b border-gray-700">
                  <h2 id="menu-title" className="text-lg font-semibold text-white">Menu</h2>
                  <button
                      onClick={() => setIsMenuOpen(false)}
                      className="p-2 rounded-full text-gray-400 hover:bg-gray-700 hover:text-white"
                      aria-label="Đóng menu"
                  >
                      <XIcon />
                  </button>
              </div>
              <nav className="flex-grow p-4 space-y-2">
                  {navItems.map(item => (
                      <button
                          key={item.id}
                          onClick={() => {
                              setView(item.id as View);
                              setIsMenuOpen(false);
                          }}
                          className={`w-full px-4 py-3 rounded-md text-base font-medium flex items-center gap-4 text-left ${
                              (['practice', 'practice_session', 'take_exam'].includes(currentView) && item.id === 'practice') || currentView === item.id
                              ? activeClasses
                              : inactiveClasses
                          }`}
                      >
                          {item.icon}
                          <span>{item.label}</span>
                      </button>
                  ))}
              </nav>
          </div>
      </div>
    </>
  );
};

export default Header;

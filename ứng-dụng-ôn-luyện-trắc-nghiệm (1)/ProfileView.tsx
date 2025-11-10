import React from 'react';
import { QuizAttempt } from '../types';
import { SyncStatus } from '../hooks/useGoogleSync';

interface ProfileViewProps {
  history: QuizAttempt[];
  onReview: (attempt: QuizAttempt) => void;
  isLoggedIn: boolean;
  syncStatus: SyncStatus;
  syncEnabled: boolean;
  onConfigureSync: () => void;
}

const ProfileView: React.FC<ProfileViewProps> = ({ history, onReview, isLoggedIn, syncStatus, syncEnabled, onConfigureSync }) => {

  const getSyncStatusMessage = () => {
      switch(syncStatus) {
          case 'idle': return 'Sẵn sàng đồng bộ hóa.';
          case 'syncing': return 'Đang đồng bộ hóa...';
          case 'synced': return 'Đã đồng bộ hóa với Google Drive.';
          case 'error': return 'Lỗi đồng bộ hóa. Vui lòng thử đăng xuất và đăng nhập lại.';
          default: return '';
      }
  }

  return (
    <div className="space-y-8">
      <div className="bg-gray-800 p-6 rounded-lg shadow-xl">
        <h2 className="text-3xl font-bold mb-6">Lịch sử làm bài</h2>
        {history.length === 0 ? (
          <p className="text-gray-400 text-center py-4">Bạn chưa hoàn thành bài luyện tập hoặc đề thi nào.</p>
        ) : (
          <div className="space-y-4">
            {history.map(attempt => {
              const scoreColor = attempt.score / attempt.totalPoints >= 0.8 ? 'text-green-400'
                                 : attempt.score / attempt.totalPoints >= 0.5 ? 'text-yellow-400'
                                 : 'text-red-400';

              return (
                <div key={attempt.id} className="bg-gray-700 p-4 rounded-lg flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                  <div className="flex-grow">
                    <span className={`px-2 py-1 text-xs font-semibold rounded-full ${attempt.isPractice ? 'bg-blue-600 text-blue-100' : 'bg-indigo-600 text-indigo-100'}`}>
                      {attempt.isPractice ? 'Luyện tập' : 'Thi'}
                    </span>
                    <h3 className="font-semibold text-lg mt-2">{attempt.quizName}</h3>
                    <p className="text-sm text-gray-400">
                      {new Date(attempt.date).toLocaleString('vi-VN')}
                    </p>
                  </div>
                  <div className="flex items-center gap-4 mt-2 md:mt-0">
                    <div className="text-left md:text-right">
                      <p className="text-sm text-gray-300">Điểm số</p>
                      <p className={`text-2xl font-bold ${scoreColor}`}>
                        {attempt.score.toFixed(2)} / {attempt.totalPoints.toFixed(2)}
                      </p>
                    </div>
                    <button
                      onClick={() => onReview(attempt)}
                      className="bg-gray-600 hover:bg-gray-500 text-white font-bold py-2 px-4 rounded-md transition-colors"
                    >
                      Xem lại
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="bg-gray-800 p-6 rounded-lg shadow-xl">
        <h2 className="text-3xl font-bold mb-4">Quản lý Dữ liệu</h2>
        {!syncEnabled ? (
            <div className="text-center space-y-4">
                <p className="text-gray-400">
                    Tính năng sao lưu và đồng bộ hóa với Google Drive chưa được cấu hình.
                </p>
                <button 
                    onClick={onConfigureSync}
                    className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded-md"
                >
                    Cấu hình Đồng bộ hóa
                </button>
            </div>
        ) : isLoggedIn ? (
             <div className="text-center">
                <p className="text-gray-300 mb-2">Dữ liệu của bạn đang được tự động sao lưu vào Google Drive.</p>
                <p className={`font-semibold ${syncStatus === 'error' ? 'text-red-400' : 'text-green-400'}`}>{getSyncStatusMessage()}</p>
             </div>
        ) : (
            <>
                <p className="text-gray-400 mb-6 text-center">
                 Đăng nhập với tài khoản Google để tự động sao lưu và đồng bộ hóa dữ liệu của bạn trên mọi thiết bị.
                </p>
            </>
        )}
      </div>
    </div>
  );
};

export default ProfileView;
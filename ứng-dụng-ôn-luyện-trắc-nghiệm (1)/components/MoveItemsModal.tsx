import React, { useState, useMemo } from 'react';
import { Selection, Subject, Lesson } from '../types';

interface MoveItemsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onMove: (destinationId: string) => void;
  selection: Selection;
  subjects: Subject[];
  lessons: Lesson[];
}

const MoveItemsModal: React.FC<MoveItemsModalProps> = ({ isOpen, onClose, onMove, selection, subjects, lessons }) => {
  const [targetSubjectId, setTargetSubjectId] = useState('');
  const [targetLessonId, setTargetLessonId] = useState('');

  const moveMode = useMemo(() => {
    if (selection.lessons.length > 0 && selection.subjects.length === 0 && selection.questions.length === 0) return 'lessons';
    if (selection.questions.length > 0 && selection.subjects.length === 0 && selection.lessons.length === 0) return 'questions';
    return 'none';
  }, [selection]);

  const filteredLessons = useMemo(() => {
    if (!targetSubjectId) return [];
    return lessons.filter(l => l.subjectId === targetSubjectId);
  }, [lessons, targetSubjectId]);
  
  const handleMove = () => {
      if (moveMode === 'lessons' && targetSubjectId) {
          onMove(targetSubjectId);
      } else if (moveMode === 'questions' && targetLessonId) {
          onMove(targetLessonId);
      } else {
          alert('Vui lòng chọn đích đến.');
      }
  };

  if (!isOpen) return null;

  const renderContent = () => {
    if (moveMode === 'lessons') {
      return (
        <div>
          <label htmlFor="subject-select" className="block text-sm font-medium text-gray-300 mb-2">
            Chọn môn học mới cho {selection.lessons.length} bài học đã chọn:
          </label>
          <select
            id="subject-select"
            value={targetSubjectId}
            onChange={(e) => setTargetSubjectId(e.target.value)}
            className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3"
          >
            <option value="">-- Chọn môn học --</option>
            {subjects.map(s => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
      );
    }

    if (moveMode === 'questions') {
      return (
        <div className="space-y-4">
          <p className="text-sm text-gray-300">
            Chọn bài học mới cho {selection.questions.length} câu hỏi đã chọn:
          </p>
          <div>
            <label htmlFor="subject-select-q" className="block text-xs font-medium text-gray-400 mb-1">
              Môn học
            </label>
            <select
              id="subject-select-q"
              value={targetSubjectId}
              onChange={(e) => {
                setTargetSubjectId(e.target.value);
                setTargetLessonId('');
              }}
              className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3"
            >
              <option value="">-- Chọn môn học --</option>
              {subjects.map(s => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="lesson-select-q" className="block text-xs font-medium text-gray-400 mb-1">
              Bài học
            </label>
            <select
              id="lesson-select-q"
              value={targetLessonId}
              onChange={(e) => setTargetLessonId(e.target.value)}
              className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3"
              disabled={!targetSubjectId || filteredLessons.length === 0}
            >
              <option value="">-- Chọn bài học --</option>
              {filteredLessons.map(l => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
             {targetSubjectId && filteredLessons.length === 0 && <p className="text-xs text-yellow-400 mt-1">Môn này chưa có bài học.</p>}
          </div>
        </div>
      );
    }
    return <p>Lựa chọn không hợp lệ để di chuyển.</p>;
  };
  
  const canMove = (moveMode === 'lessons' && targetSubjectId) || (moveMode === 'questions' && targetLessonId);

  return (
    <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-800 rounded-lg p-6 w-full max-w-md shadow-xl border border-gray-600">
        <h3 className="text-xl font-bold text-indigo-400 mb-4">
          Di chuyển các mục đã chọn
        </h3>
        <div className="text-gray-300 mb-6">
          {renderContent()}
        </div>
        <div className="flex justify-end gap-3">
          <button
            onClick={onClose}
            className="bg-gray-600 hover:bg-gray-700 text-white font-bold py-2 px-4 rounded-md transition-colors"
          >
            Hủy
          </button>
          <button
            onClick={handleMove}
            disabled={!canMove}
            className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2 px-4 rounded-md transition-colors disabled:bg-gray-500 disabled:cursor-not-allowed"
          >
            Di chuyển
          </button>
        </div>
      </div>
    </div>
  );
};

export default MoveItemsModal;

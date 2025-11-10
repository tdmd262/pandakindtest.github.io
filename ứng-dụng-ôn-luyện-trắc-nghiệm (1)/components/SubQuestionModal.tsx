import React, { useState, useEffect } from 'react';
import { produce } from 'immer';
import { SubQuestion } from '../types';
import { PlusIcon, TrashIcon } from './Icons';

export const getDefaultSubQuestion = (type: SubQuestion['type']): SubQuestion => {
    switch(type) {
        case 'multiple_select':
            return { type: 'multiple_select', questionText: '', answers: [{ text: '' }, { text: '' }], correctAnswerIndices: [], points: 1, explanation: '', difficulty: 'Thông hiểu' };
        case 'true_false':
            return { type: 'true_false', questionText: '', correctAnswer: true, points: 1, explanation: '', difficulty: 'Thông hiểu' };
        case 'fill_in_blank':
             return { type: 'fill_in_blank', questionText: '', correctAnswers: [['']], points: 1, explanation: '', difficulty: 'Thông hiểu' };
        case 'multiple_choice':
        default:
            return { type: 'multiple_choice', questionText: '', answers: [{ text: '' }, { text: '' }], correctAnswerIndex: 0, points: 1, explanation: '', difficulty: 'Thông hiểu' };
    }
}

const SubQuestionModal: React.FC<{
    subQuestion: SubQuestion | null,
    onSave: (sq: SubQuestion) => void,
    onClose: () => void
}> = ({ subQuestion, onSave, onClose }) => {
    const [currentSubQuestion, setCurrentSubQuestion] = useState<SubQuestion>(
        subQuestion || getDefaultSubQuestion('multiple_choice')
    );
    
    useEffect(() => {
        if (subQuestion) {
            setCurrentSubQuestion(subQuestion);
        } else {
            setCurrentSubQuestion(getDefaultSubQuestion('multiple_choice'));
        }
    }, [subQuestion]);

    const handleTypeChange = (newType: SubQuestion['type']) => {
        const newSQ = getDefaultSubQuestion(newType);
        setCurrentSubQuestion({
            ...newSQ,
            questionText: currentSubQuestion.questionText,
            points: currentSubQuestion.points,
            explanation: currentSubQuestion.explanation,
        });
    }

    const handleSave = () => {
        // Add validation here if needed
        onSave(currentSubQuestion);
    };
    
    const handleSubAnswerChange = (type: 'multiple_choice' | 'multiple_select', index: number, text: string) => {
        setCurrentSubQuestion(produce(draft => {
            if ((draft.type === type) && draft.answers) {
                draft.answers[index].text = text;
            }
        }));
    };

    const handleAddSubAnswer = (type: 'multiple_choice' | 'multiple_select') => {
        setCurrentSubQuestion(produce(draft => {
            if ((draft.type === type) && draft.answers) {
                draft.answers.push({ text: '' });
            }
        }));
    };

    const handleRemoveSubAnswer = (type: 'multiple_choice' | 'multiple_select', index: number) => {
        setCurrentSubQuestion(produce(draft => {
            if ((draft.type === type) && draft.answers && draft.answers.length > 2) {
                draft.answers.splice(index, 1);
                if(draft.type === 'multiple_choice') {
                    if (draft.correctAnswerIndex === index) {
                        draft.correctAnswerIndex = 0;
                    } else if (draft.correctAnswerIndex > index) {
                        draft.correctAnswerIndex -= 1;
                    }
                } else if (draft.type === 'multiple_select') {
                    draft.correctAnswerIndices = draft.correctAnswerIndices.filter(i => i !== index).map(i => i > index ? i - 1 : i);
                }
            } else {
                alert('Phải có ít nhất 2 đáp án.');
            }
        }));
    };


    const renderSubQuestionFields = () => {
        switch (currentSubQuestion.type) {
            case 'multiple_choice':
                return (
                    <div className="space-y-2">
                        {(currentSubQuestion.answers || []).map((ans, idx) => (
                             <div key={idx} className="flex items-center gap-2">
                                <input type="radio" name="sub_mc_correct" checked={currentSubQuestion.correctAnswerIndex === idx} onChange={() => setCurrentSubQuestion(produce(draft => { if(draft.type === 'multiple_choice') draft.correctAnswerIndex = idx; }))} />
                                <input type="text" value={ans.text} onChange={e => handleSubAnswerChange('multiple_choice', idx, e.target.value)} className="w-full bg-gray-600 p-1 rounded text-sm" placeholder={`Đáp án ${idx+1}`} />
                                <button type="button" onClick={() => handleRemoveSubAnswer('multiple_choice', idx)} className="p-1 text-red-400 rounded-full hover:bg-red-500/20"><TrashIcon className="h-4 w-4"/></button>
                             </div>
                        ))}
                         <button type="button" onClick={() => handleAddSubAnswer('multiple_choice')} className="text-xs text-indigo-400 hover:underline"><PlusIcon className="inline h-3 w-3"/> Thêm đáp án</button>
                    </div>
                );
            case 'multiple_select':
                 return (
                    <div className="space-y-2">
                        {(currentSubQuestion.answers || []).map((ans, idx) => (
                             <div key={idx} className="flex items-center gap-2">
                                <input type="checkbox" checked={currentSubQuestion.correctAnswerIndices.includes(idx)} onChange={() => setCurrentSubQuestion(produce(draft => {
                                    if(draft.type === 'multiple_select') {
                                        const pos = draft.correctAnswerIndices.indexOf(idx);
                                        if (pos > -1) draft.correctAnswerIndices.splice(pos, 1); else draft.correctAnswerIndices.push(idx);
                                    }
                                }))} />
                                <input type="text" value={ans.text} onChange={e => handleSubAnswerChange('multiple_select', idx, e.target.value)} className="w-full bg-gray-600 p-1 rounded text-sm" placeholder={`Đáp án ${idx+1}`} />
                                <button type="button" onClick={() => handleRemoveSubAnswer('multiple_select', idx)} className="p-1 text-red-400 rounded-full hover:bg-red-500/20"><TrashIcon className="h-4 w-4"/></button>
                             </div>
                        ))}
                        <button type="button" onClick={() => handleAddSubAnswer('multiple_select')} className="text-xs text-indigo-400 hover:underline"><PlusIcon className="inline h-3 w-3"/> Thêm đáp án</button>
                    </div>
                );
            case 'true_false':
                return (
                    <div className="flex gap-4"><label className="flex items-center gap-2 text-sm"><input type="radio" name="sub_tf_correct" checked={currentSubQuestion.correctAnswer} onChange={() => setCurrentSubQuestion(produce(draft => { if(draft.type === 'true_false') draft.correctAnswer = true; }))} /> Đúng</label><label className="flex items-center gap-2 text-sm"><input type="radio" name="sub_tf_correct" checked={!currentSubQuestion.correctAnswer} onChange={() => setCurrentSubQuestion(produce(draft => { if(draft.type === 'true_false') draft.correctAnswer = false; }))} /> Sai</label></div>
                );
            case 'fill_in_blank':
                 return (
                    <div>
                         <p className="text-xs text-gray-400 mb-1">Dùng `[____]` trong câu hỏi. Nếu có nhiều đáp án đúng, phân cách bằng dấu `;`</p>
                         <input type="text" value={(currentSubQuestion.correctAnswers[0] || []).join('; ')} onChange={e => setCurrentSubQuestion(produce(draft => {
                             if(draft.type === 'fill_in_blank') draft.correctAnswers = [e.target.value.split(';').map(s => s.trim())];
                         }))} className="w-full bg-gray-600 p-1 rounded text-sm" placeholder="Đáp án đúng" />
                    </div>
                );
            default:
                return <p>Loại câu hỏi con này chưa được hỗ trợ.</p>;
        }
    }

    return (
         <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
            <div className="bg-gray-800 p-6 rounded-lg w-full max-w-xl space-y-4">
                <div className="flex justify-between items-center">
                    <h3 className="font-bold text-lg">Thêm/Sửa câu hỏi con</h3>
                    <select value={currentSubQuestion.type} onChange={e => handleTypeChange(e.target.value as SubQuestion['type'])} className="bg-gray-700 p-2 rounded-md text-sm">
                        <option value="multiple_choice">Trắc nghiệm (1 đáp án)</option>
                        <option value="multiple_select">Trắc nghiệm (Nhiều đáp án)</option>
                        <option value="true_false">Đúng/Sai</option>
                        <option value="fill_in_blank">Điền vào chỗ trống</option>
                    </select>
                </div>
                <div className="space-y-3">
                    <textarea value={currentSubQuestion.questionText} onChange={e => setCurrentSubQuestion(sq => ({...sq, questionText: e.target.value}))} className="w-full bg-gray-700 rounded p-2" rows={3} placeholder="Nội dung câu hỏi con..."></textarea>
                    {renderSubQuestionFields()}
                     <div className="grid grid-cols-2 gap-4">
                         <input type="number" step="any" value={currentSubQuestion.points} onChange={e => setCurrentSubQuestion(sq => ({...sq, points: parseFloat(e.target.value) || 0}))} className="bg-gray-700 p-2 rounded w-full" placeholder="Điểm"/>
                        <select value={currentSubQuestion.difficulty} onChange={e => setCurrentSubQuestion(sq => ({...sq, difficulty: e.target.value as SubQuestion['difficulty']}))} className="w-full bg-gray-700 p-2 rounded">
                            <option>Nhận biết</option>
                            <option>Thông hiểu</option>
                            <option>Vận dụng</option>
                            <option>Vận dụng cao</option>
                        </select>
                     </div>
                    <textarea value={currentSubQuestion.explanation} onChange={e => setCurrentSubQuestion(sq => ({...sq, explanation: e.target.value}))} className="w-full bg-gray-700 rounded p-2" rows={2} placeholder="Giải thích câu hỏi con..."></textarea>
                </div>
                <div className="flex justify-end gap-2">
                    <button onClick={onClose} className="bg-gray-600 px-4 py-2 rounded-md">Hủy</button>
                    <button onClick={handleSave} className="bg-indigo-600 px-4 py-2 rounded-md">Lưu</button>
                </div>
            </div>
        </div>
    )
}
export default SubQuestionModal;

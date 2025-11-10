import React, { useState, useMemo, useEffect } from 'react';
import { Deck, Card } from '../types';
import { XIcon } from './Icons';

interface SharedDeckStudyViewProps {
  data: {
    deck: Deck;
    cards: Card[];
  };
  onExit: () => void;
}

const SharedDeckStudyView: React.FC<SharedDeckStudyViewProps> = ({ data, onExit }) => {
    const { deck, cards } = data;
    const [currentIndex, setCurrentIndex] = useState(0);
    const [isFlipped, setIsFlipped] = useState(false);
    const [userAnswer, setUserAnswer] = useState('');

    const card = useMemo(() => cards[currentIndex], [cards, currentIndex]);

    useEffect(() => {
        setIsFlipped(false);
        setUserAnswer('');
    }, [currentIndex]);

    const handleNext = () => {
        setCurrentIndex(prev => Math.min(cards.length - 1, prev + 1));
    };

    const handlePrev = () => {
        setCurrentIndex(prev => Math.max(0, prev - 1));
    };

    if (!card) {
        return (
            <div className="bg-gray-900 text-white min-h-screen flex flex-col items-center justify-center p-4">
                <h2 className="text-2xl font-bold mb-4">Không có thẻ nào trong bộ thẻ này.</h2>
                <button onClick={onExit} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2 px-6 rounded-lg">Thoát</button>
            </div>
        );
    }

    const getCorrectAnswer = (c: Card): string => {
        switch (c.cardType) {
            case 'vocabulary':
                return c.vocabularyWord || '';
            default:
                // Strip HTML for comparison
                return c.back.replace(/<[^>]*>?/gm, '');
        }
    };
    
    const checkResult = useMemo(() => {
        if (!isFlipped) return null;
        const correctAnswer = getCorrectAnswer(card);
        const cleanUserAnswer = userAnswer.trim();
        const isCorrect = cleanUserAnswer.toLowerCase() === correctAnswer.toLowerCase().trim();

        return { isCorrect, correctAnswer };
    }, [isFlipped, card, userAnswer]);

    const renderCardContent = (side: 'front' | 'back') => {
        const isVocab = card.cardType === 'vocabulary';
        
        if (side === 'front') {
            return (
                <div className="space-y-6 flex flex-col items-center">
                    {isVocab ? (
                        <div className="text-center space-y-4">
                            {card.cloze && <h2 className="text-3xl font-bold text-indigo-400" dangerouslySetInnerHTML={{__html: card.cloze.replace(/_/g, '<span class="text-gray-600">_</span>')}}></h2>}
                            <div className="text-lg text-gray-300" dangerouslySetInnerHTML={{ __html: card.definition || '' }}></div>
                            {card.imageUrl && <img src={card.imageUrl} alt="Hint" className="max-w-xs max-h-48 mx-auto rounded-lg mt-3 opacity-80" />}
                        </div>
                    ) : (
                        <div className="prose prose-invert prose-lg mx-auto" dangerouslySetInnerHTML={{ __html: card.front }} />
                    )}
                    <div className="my-6 w-full">
                        <input
                            type="text"
                            value={userAnswer}
                            onChange={(e) => setUserAnswer(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); setIsFlipped(true); } }}
                            placeholder="Gõ câu trả lời của bạn..."
                            className="w-full max-w-md mx-auto bg-gray-900 border-b-2 border-indigo-500 text-center text-xl p-2 focus:outline-none"
                        />
                    </div>
                </div>
            );
        }

        // Back side
        return (
            <div className="space-y-4 text-center">
                <div className={`p-4 rounded-lg mb-4 ${checkResult?.isCorrect ? 'bg-green-900/50 border-green-700' : 'bg-red-900/50 border-red-700'} border`}>
                    <p className="text-sm text-gray-400">Câu trả lời của bạn:</p>
                    <p className={`text-xl font-semibold ${checkResult?.isCorrect ? 'text-green-300' : 'text-red-300'}`}>{userAnswer || '(bỏ trống)'}</p>
                    {!checkResult?.isCorrect && (
                         <div className="mt-2 pt-2 border-t border-gray-600">
                             <p className="text-sm text-gray-400">Đáp án đúng:</p>
                             <p className="text-xl font-semibold text-green-300">{checkResult?.correctAnswer}</p>
                         </div>
                    )}
                </div>

                {isVocab ? (
                    <>
                        <div className="text-4xl font-bold">{card.vocabularyWord}</div>
                        {card.phonetic && <p className="text-xl text-cyan-400">{card.phonetic}</p>}
                        {card.audioUrl && <audio controls src={card.audioUrl} className="mx-auto my-4 max-w-full h-8"></audio>}
                        <div className="text-lg text-gray-300" dangerouslySetInnerHTML={{ __html: card.definition || '' }}></div>
                        {card.example && <div className="text-base italic text-gray-400 p-2 border-l-2 border-gray-600 my-2" dangerouslySetInnerHTML={{ __html: card.example }}></div>}
                        {card.synonymsAntonyms && <p className="text-sm text-purple-400">{card.synonymsAntonyms}</p>}
                        {card.imageUrl && <img src={card.imageUrl} alt="Illustration" className="max-w-xs max-h-48 mx-auto rounded-lg mt-3" />}
                    </>
                ) : (
                    <div className="prose prose-invert prose-lg mx-auto" dangerouslySetInnerHTML={{ __html: card.back }} />
                )}
            </div>
        );
    };

    return (
        <div className="bg-gray-900 text-white min-h-screen flex flex-col items-center justify-center p-4 relative">
            <button onClick={onExit} className="absolute top-4 right-4 p-2 text-gray-400 hover:text-white hover:bg-gray-700 rounded-full z-10">
                <XIcon className="h-6 w-6" />
            </button>

            <div className="w-full max-w-3xl flex-grow flex flex-col justify-center">
                <h1 className="text-3xl font-bold text-center mb-2 text-indigo-400">{deck.name}</h1>
                {deck.description && <p className="text-center text-gray-400 mb-8">{deck.description}</p>}
                
                <div style={{ perspective: '1000px' }}>
                    <div className={`relative w-full min-h-[40vh] transition-transform duration-500 ease-in-out`} style={{ transformStyle: 'preserve-3d', transform: isFlipped ? 'rotateY(180deg)' : 'rotateY(0deg)' }}>
                        <div className="absolute inset-0 bg-gray-800 p-4 sm:p-8 rounded-xl shadow-2xl flex flex-col justify-center" style={{ backfaceVisibility: 'hidden' }}>
                           {renderCardContent('front')}
                        </div>
                        <div className="absolute inset-0 bg-gray-800 p-4 sm:p-8 rounded-xl shadow-2xl flex flex-col justify-center overflow-y-auto" style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}>
                           {renderCardContent('back')}
                        </div>
                    </div>
                </div>

                <div className="mt-8 text-center">
                    <button onClick={() => setIsFlipped(f => !f)} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3 px-12 rounded-lg">
                        {isFlipped ? 'Xem lại' : 'Kiểm tra'}
                    </button>
                </div>
            </div>

            <div className="w-full max-w-3xl mt-8">
                 <div className="flex justify-between items-center text-gray-400">
                    <button onClick={handlePrev} disabled={currentIndex === 0} className="px-6 py-2 bg-gray-700 rounded-lg disabled:opacity-50">Trước</button>
                    <span>Thẻ {currentIndex + 1} / {cards.length}</span>
                    <button onClick={handleNext} disabled={currentIndex === cards.length - 1} className="px-6 py-2 bg-gray-700 rounded-lg disabled:opacity-50">Sau</button>
                </div>
            </div>
        </div>
    );
};

export default SharedDeckStudyView;
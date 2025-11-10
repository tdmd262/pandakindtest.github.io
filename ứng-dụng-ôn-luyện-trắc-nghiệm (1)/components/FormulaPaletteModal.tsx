import React, { useState } from 'react';
import MathRenderer from './MathRenderer';

interface FormulaPaletteModalProps {
  onInsert: (formula: string) => void;
  onClose: () => void;
}

const formulas = {
  'Toán học': [
    { display: '\\frac{a}{b}', code: '\\frac{a}{b}' }, { display: 'x^{n}', code: 'x^{n}' },
    { display: 'x_{n}', code: 'x_{n}' }, { display: '\\sqrt{x}', code: '\\sqrt{x}' },
    { display: '\\sqrt[n]{x}', code: '\\sqrt[n]{x}' }, { display: '\\int_{a}^{b}', code: '\\int_{a}^{b} f(x) dx' },
    { display: '\\sum_{i=1}^{n}', code: '\\sum_{i=1}^{n} a_i' }, { display: '\\lim_{x \\to a}', code: '\\lim_{x \\to a} f(x)' },
    { display: '\\log_{b}(x)', code: '\\log_{b}(x)' }, { display: '\\sin(x)', code: '\\sin(x)' },
    { display: '\\cos(x)', code: '\\cos(x)' }, { display: '\\tan(x)', code: '\\tan(x)' },
    { display: '\\vec{v}', code: '\\vec{v}' }, { display: 'A \\cup B', code: 'A \\cup B' },
    { display: 'A \\cap B', code: 'A \\cap B' }, { display: '\\infty', code: '\\infty' },
  ],
  'Hóa học': [
    { display: 'H_2O', code: 'H_2O' }, { display: 'CO_2', code: 'CO_2' },
    { display: 'C_6H_{12}O_6', code: 'C_6H_{12}O_6' }, { display: 'A \\xrightarrow{t}', code: 'A \\xrightarrow{t^\\circ} B' },
    { display: 'A \\rightleftharpoons B', code: 'A \\rightleftharpoons B' }, { display: 'SO_4^{2-}', code: 'SO_4^{2-}' },
    { display: 'NH_4^{+}', code: 'NH_4^{+}' },
  ],
  'Ký tự Hy Lạp': [
    { display: '\\alpha', code: '\\alpha' }, { display: '\\beta', code: '\\beta' }, { display: '\\gamma', code: '\\gamma' },
    { display: '\\delta', code: '\\delta' }, { display: '\\epsilon', code: '\\epsilon' }, { display: '\\zeta', code: '\\zeta' },
    { display: '\\eta', code: '\\eta' }, { display: '\\theta', code: '\\theta' }, { display: '\\iota', code: '\\iota' },
    { display: '\\kappa', code: '\\kappa' }, { display: '\\lambda', code: '\\lambda' }, { display: '\\mu', code: '\\mu' },
    { display: '\\nu', code: '\\nu' }, { display: '\\xi', code: '\\xi' }, { display: '\\pi', code: '\\pi' },
    { display: '\\rho', code: '\\rho' }, { display: '\\sigma', code: '\\sigma' }, { display: '\\tau', code: '\\tau' },
    { display: '\\upsilon', code: '\\upsilon' }, { display: '\\phi', code: '\\phi' }, { display: '\\chi', code: '\\chi' },
    { display: '\\psi', code: '\\psi' }, { display: '\\omega', code: '\\omega' },
  ],
};

const FormulaPaletteModal: React.FC<FormulaPaletteModalProps> = ({ onInsert, onClose }) => {
  const [activeTab, setActiveTab] = useState<keyof typeof formulas>('Toán học');

  return (
    <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-800 rounded-lg p-6 w-full max-w-lg shadow-xl space-y-4 max-h-full flex flex-col">
        <h3 className="text-xl font-bold">Bảng chọn công thức</h3>
        <div className="border-b border-gray-700">
          <nav className="flex space-x-4" aria-label="Tabs">
            {Object.keys(formulas).map((tabName) => (
              <button
                key={tabName}
                type="button"
                onClick={() => setActiveTab(tabName as keyof typeof formulas)}
                className={`${
                  activeTab === tabName
                    ? 'border-indigo-500 text-indigo-400'
                    : 'border-transparent text-gray-400 hover:text-gray-200 hover:border-gray-500'
                } whitespace-nowrap py-2 px-1 border-b-2 font-medium text-sm`}
              >
                {tabName}
              </button>
            ))}
          </nav>
        </div>
        <div className="flex-grow overflow-y-auto p-2 bg-gray-900/50 rounded-md">
          <div className="flex flex-wrap gap-2">
            {formulas[activeTab].map(({ display, code }, index) => (
              <button
                key={index}
                type="button"
                onClick={() => onInsert(code)}
                className="bg-gray-700 hover:bg-gray-600 rounded h-10 px-3 flex items-center justify-center text-lg transition-colors"
                title={code}
              >
                <MathRenderer text={`$${display}$`} />
              </button>
            ))}
          </div>
        </div>
        <div className="flex justify-end">
          <button onClick={onClose} className="bg-gray-600 hover:bg-gray-700 text-white py-2 px-4 rounded-md">
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};

export default FormulaPaletteModal;
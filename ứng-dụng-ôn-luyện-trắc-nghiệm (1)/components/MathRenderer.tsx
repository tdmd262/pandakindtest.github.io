
import React, { useMemo } from 'react';

declare var katex: any;

interface MathRendererProps {
  text: string;
}

const MathRenderer: React.FC<MathRendererProps> = ({ text }) => {
  const renderedParts = useMemo(() => {
    if (typeof katex === 'undefined') {
      return [<span key="0">{text}</span>];
    }
    
    // Regex to find KaTeX blocks: $$...$$ or $...$
    const regex = /(\$\$[\s\S]*?\$\$|\$[\s\S]*?\$)/g;
    const parts = text.split(regex);

    return parts.map((part, index) => {
      if (part.startsWith('$$') && part.endsWith('$$')) {
        const math = part.substring(2, part.length - 2);
        try {
          const html = katex.renderToString(math, { displayMode: true, throwOnError: false });
          return <span key={index} dangerouslySetInnerHTML={{ __html: html }} />;
        } catch (e) {
          return <span key={index} className="text-red-400">{part}</span>;
        }
      } else if (part.startsWith('$') && part.endsWith('$')) {
        const math = part.substring(1, part.length - 1);
        try {
          const html = katex.renderToString(math, { displayMode: false, throwOnError: false });
          return <span key={index} dangerouslySetInnerHTML={{ __html: html }} />;
        } catch (e) {
          return <span key={index} className="text-red-400">{part}</span>;
        }
      } else {
        return <span key={index}>{part}</span>;
      }
    });
  }, [text]);

  return <>{renderedParts}</>;
};

export default MathRenderer;

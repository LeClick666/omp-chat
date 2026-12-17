import { useState, useEffect } from 'preact/compat';

let mathPluginsLoaded = false;
let mathPluginsPromise: Promise<{ remarkMath: any; rehypeKatex: any }> | null = null;

const loadMathPlugins = async () => {
    if (mathPluginsLoaded && mathPluginsPromise) return mathPluginsPromise;
    
    if (!mathPluginsPromise) {
        mathPluginsPromise = Promise.all([
            import('remark-math'),
            import('rehype-katex'),
            import('katex/dist/katex.min.css')
        ]).then(([remarkMathModule, rehypeKatexModule]) => {
            mathPluginsLoaded = true;
            return {
                remarkMath: remarkMathModule.default,
                rehypeKatex: rehypeKatexModule.default
            };
        });
    }
    
    return mathPluginsPromise;
};

export const hasMathContent = (text: string): boolean => {
    if (!text) return false;
    return /\$\$|\$|\\[\[\(]/.test(text);
};

export const convertLatexToMarkdownMath = (text: string): string => {
    if (!text) return text;
    let converted = text.replace(/\\\[([\s\S]*?)\\\]/g, (match, formula) => {
        const trimmedFormula = formula.replace(/^\s*\n/, '').replace(/\n\s*$/, '');
        return `\n$$\n${trimmedFormula}\n$$\n`;
    });
    converted = converted.replace(/\\\(([\s\S]*?)\\\)/g, (match, formula) => {
        const trimmedFormula = formula.trim();
        return `$${trimmedFormula}$`;
    });
    return converted;
};

export const useMathPlugins = (text: string) => {
    const [mathPlugins, setMathPlugins] = useState<{ remarkMath: any; rehypeKatex: any } | null>(null);
    const [isMathReady, setIsMathReady] = useState(false);
    const hasMath = hasMathContent(text);
    
    useEffect(() => {
        if (hasMath) {
            loadMathPlugins().then(plugins => {
                setMathPlugins(plugins);
                setIsMathReady(true);
            });
        } else {
            setIsMathReady(true);
        }
    }, [hasMath]);
    
    return {
        mathPlugins,
        isMathReady,
        hasMath
    };
};
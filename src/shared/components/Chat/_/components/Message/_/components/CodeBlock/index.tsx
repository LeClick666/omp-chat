import { memo } from 'preact/compat';
import { useEffect, useState } from 'preact/hooks';
import type { HLJSApi, LanguageFn } from 'highlight.js';
import { CopyButton } from '../CopyButton';
import styles from './CodeBlock.module.scss';

const languageImports: Record<string, () => Promise<{ default: LanguageFn }>> = {
    'javascript': () => import('highlight.js/lib/languages/javascript'),
    'python': () => import('highlight.js/lib/languages/python'),
    'typescript': () => import('highlight.js/lib/languages/typescript'),
    'xml': () => import('highlight.js/lib/languages/xml'),
    'css': () => import('highlight.js/lib/languages/css'),
    'json': () => import('highlight.js/lib/languages/json'),
    'sql': () => import('highlight.js/lib/languages/sql'),
    'bash': () => import('highlight.js/lib/languages/bash'),
    'markdown': () => import('highlight.js/lib/languages/markdown'),
    'cpp': () => import('highlight.js/lib/languages/cpp'),
    'java': () => import('highlight.js/lib/languages/java'),
    'php': () => import('highlight.js/lib/languages/php'),
    'ruby': () => import('highlight.js/lib/languages/ruby'),
    'go': () => import('highlight.js/lib/languages/go'),
    'rust': () => import('highlight.js/lib/languages/rust'),
    'swift': () => import('highlight.js/lib/languages/swift'),
    'kotlin': () => import('highlight.js/lib/languages/kotlin'),
    'scala': () => import('highlight.js/lib/languages/scala'),
    'csharp': () => import('highlight.js/lib/languages/csharp'),
    'objectivec': () => import('highlight.js/lib/languages/objectivec'),
    'r': () => import('highlight.js/lib/languages/r'),
    'dart': () => import('highlight.js/lib/languages/dart'),
    'haskell': () => import('highlight.js/lib/languages/haskell'),
    'lua': () => import('highlight.js/lib/languages/lua'),
    'perl': () => import('highlight.js/lib/languages/perl'),
    'yaml': () => import('highlight.js/lib/languages/yaml'),
    'dockerfile': () => import('highlight.js/lib/languages/dockerfile'),
    'groovy': () => import('highlight.js/lib/languages/groovy'),
    'ini': () => import('highlight.js/lib/languages/ini'),
    'latex': () => import('highlight.js/lib/languages/latex'),
    'makefile': () => import('highlight.js/lib/languages/makefile'),
    'nginx': () => import('highlight.js/lib/languages/nginx'),
    'powershell': () => import('highlight.js/lib/languages/powershell'),
    'protobuf': () => import('highlight.js/lib/languages/protobuf'),
    'scss': () => import('highlight.js/lib/languages/scss'),
    'stylus': () => import('highlight.js/lib/languages/stylus'),
    'vbnet': () => import('highlight.js/lib/languages/vbnet'),
    'wasm': () => import('highlight.js/lib/languages/wasm'),
    'graphql': () => import('highlight.js/lib/languages/graphql'),
    'clojure': () => import('highlight.js/lib/languages/clojure'),
    'elixir': () => import('highlight.js/lib/languages/elixir'),
    'erlang': () => import('highlight.js/lib/languages/erlang'),
    'fortran': () => import('highlight.js/lib/languages/fortran'),
    'lisp': () => import('highlight.js/lib/languages/lisp'),
    'matlab': () => import('highlight.js/lib/languages/matlab'),
    'ocaml': () => import('highlight.js/lib/languages/ocaml'),
    'prolog': () => import('highlight.js/lib/languages/prolog'),
    'scheme': () => import('highlight.js/lib/languages/scheme'),
    'verilog': () => import('highlight.js/lib/languages/verilog'),
    'vhdl': () => import('highlight.js/lib/languages/vhdl'),
};

// Алиасы языков
const languageAliases: { [key: string]: string } = {
    'html': 'xml',
    'jsx': 'javascript',
    'tsx': 'typescript',
    'c++': 'cpp',
    'sh': 'bash',
    'shell': 'bash',
    'console': 'bash',
    'shellsession': 'bash',
    'patch': 'diff',
    'edit': 'diff',
    'zsh': 'bash',
    'c': 'cpp',
    'c#': 'csharp',
    'cs': 'csharp',
    'py': 'python',
    'js': 'javascript',
    'ts': 'typescript',
    'yml': 'yaml',
    'rs': 'rust',
    'mjs': 'javascript',
    'cjs': 'javascript',
    'jsonc': 'json',
    'ps1': 'powershell',
    'toml': 'ini',
    'pl': 'perl',
    'rb': 'ruby',
    'ps': 'powershell',
    'psm1': 'powershell',
    'docker': 'dockerfile',
    'md': 'markdown',
};

const grammars = new Map<string, Promise<HLJSApi>>();

function loadLanguage(language: string) {
    const pending = grammars.get(language);
    if (pending) return pending;
    const loaded = Promise.all([import('highlight.js/lib/core'), languageImports[language]()])
        .then(([{ default: hljs }, { default: grammar }]) => {
            hljs.registerLanguage(language, api => {
                const definition = grammar(api);
                if (language === 'bash') {
                    // Bash knows shell builtins, but not project-specific executables.
                    definition.contains.push({
                        match: [/(?:^[ \t]*|[|;&][ \t]*)(?:\$[ \t]+)?/, /[a-zA-Z_][\w.-]*\b(?![=])/],
                        scope: { 2: 'built_in' },
                    });
                }
                return definition;
            });
            return hljs;
        });
    grammars.set(language, loaded);
    return loaded;
}

function Highlight({ text, language }: { text: string; language: string }) {
    const [hljs, setHljs] = useState<HLJSApi>();
    useEffect(() => {
        let active = true;
        loadLanguage(language).then(api => {
            if (active) setHljs(api);
        }, error => {
            grammars.delete(language);
            console.error(`Не удалось загрузить подсветку ${language}`, error);
        });
        return () => { active = false; };
    }, [language]);

    if (!hljs) return <code>{text}</code>;
    // Only highlight.js's escaped output goes through the HTML renderer.
    const { value } = hljs.highlight(text, { language, ignoreIllegals: true });
    return <code className={`language-${language}`} dangerouslySetInnerHTML={{ __html: value }} />;
}

// OMP edit calls use directives before the tool returns a unified diff.
// Keep the original text (including line breaks) for selection and copying.
function Diff({ text }: { text: string }) {
    let section: string | undefined;
    const lines = text.split('\n');
    return <code className={styles.diff}>{lines.map((line, index) => {
        const marker = /^@@:(open|begin|end|find|repn?|before|after)\b/.exec(line)?.[1];
        let color = section;
        if (marker) {
            if (marker === 'find') {
                let next = index + 1;
                while (next < lines.length && !lines[next].startsWith('@@:')) next++;
                section = lines[next]?.startsWith('@@:rep') ? styles.removed : styles.context;
            } else {
                section = /^(repn?|before|after)$/.test(marker) ? styles.added : undefined;
            }
            color = styles.meta;
        } else if (!section) {
            if (/^(?:diff --git |index |@@|--- |\+\+\+ )/.test(line)) color = styles.meta;
            else if (line.startsWith('+')) color = styles.added;
            else if (line.startsWith('-')) color = styles.removed;
        }
        return <span key={index} className={color}>{line}{index + 1 < lines.length && '\n'}</span>;
    })}</code>;
}

type CodeProps = {
    text: string;
    language?: string;
    isStreaming?: boolean;
    truncated?: boolean;
};

export const CodeBlock = memo(function CodeBlock({ text, language = '', isStreaming, truncated }: CodeProps) {
    const key = language.toLowerCase();
    const canonical = Object.hasOwn(languageAliases, key) ? languageAliases[key] : key;
    const [stable, setStable] = useState(false);
    useEffect(() => {
        if (!isStreaming || stable || truncated) return;
        const timer = setTimeout(() => setStable(true), 300);
        return () => clearTimeout(timer);
    }, [text, isStreaming, stable, truncated]);

    return <div className={styles.codeBlockWrapper} data-swipe-ignore="true">
        <div className={styles.codeHeader}>
            <span className={styles.codeLanguage}>{language || 'Текст'}</span>
            {!truncated && (!isStreaming || stable) && (
                <CopyButton className={styles.codeBlockCopy} text={text} label="Скопировать код" />
            )}
        </div>
        <pre className={styles.source} data-scroll-block="true">
            {canonical === 'diff' ? <Diff text={text} />
                : Object.hasOwn(languageImports, canonical) ? <Highlight key={canonical} text={text} language={canonical} />
                : <code>{text}</code>}
        </pre>
    </div>;
});
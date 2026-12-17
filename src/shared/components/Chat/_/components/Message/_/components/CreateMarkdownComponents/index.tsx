import type { Components } from 'react-markdown';
import { CodeBlock } from '../CodeBlock';
import { Table, Th, Td } from '../ui/Table';
import styles from './CreateMarkdownComponents.module.scss';

export const createMarkdownComponents = (isStreaming: boolean): Components => ({
    pre: ({ node, children }) => {
        const code = node?.children[0];
        if (code?.type !== 'element' || code.tagName !== 'code') return <pre>{children}</pre>;
        const value = code.children[0];
        const language = /(?:^|\s)language-(\S+)/.exec(String(code.properties.className ?? ''))?.[1];
        return <CodeBlock text={value?.type === 'text' ? value.value.replace(/\n$/, '') : ''} language={language} isStreaming={isStreaming} />;
    },
    code: ({ children }) => <code className={styles.inlineCode}>{children}</code>,
    h1: ({ children, node, ...props }) => (
        <h1 className={styles.markdownH1} {...props}>{children}</h1>
    ),
    h2: ({ children, node, ...props }) => (
        <h2 className={styles.markdownH2} {...props}>{children}</h2>
    ),
    h3: ({ children, node, ...props }) => (
        <h3 className={styles.markdownH3} {...props}>{children}</h3>
    ),
    h4: ({ children, node, ...props }) => (
        <h4 className={styles.markdownH4} {...props}>{children}</h4>
    ),
    h5: ({ children, node, ...props }) => (
        <h5 className={styles.markdownH5} {...props}>{children}</h5>
    ),
    h6: ({ children, node, ...props }) => (
        <h6 className={styles.markdownH6} {...props}>{children}</h6>
    ),
    p: ({ children, node, ...props }) => (
        <p className={styles.markdownP} {...props}>{children}</p>
    ),
    ul: ({ children, node, ...props }) => (
        <ul className={styles.markdownUl} {...props}>{children}</ul>
    ),
    ol: ({ children, node, ...props }) => (
        <ol className={styles.markdownOl} {...props}>{children}</ol>
    ),
    li: ({ children, node, ...props }) => (
        <li className={styles.markdownLi} {...props}>{children}</li>
    ),
    blockquote: ({ children, node, ...props }) => (
        <blockquote className={styles.markdownBlockquote} {...props}>{children}</blockquote>
    ),
    table: Table,
    th: Th,
    td: Td,
    a: ({ children, href, title }) => href
        ? <a href={href} title={title} target="_blank" rel="noopener noreferrer">{children}</a>
        : <>{children}</>,
    hr: () => <hr className={styles.markdownHr} />,
    strong: ({ children, node, ...props }) => (
        <strong className={styles.markdownStrong} {...props}>{children}</strong>
    ),
    em: ({ children, node, ...props }) => (
        <em className={styles.markdownEm} {...props}>{children}</em>
    ),
    del: ({ children, node, ...props }) => (
        <del className={styles.markdownDel} {...props}>{children}</del>
    ),
    img: ({ src, alt, node, ...props }) => (
        <img 
            className={styles.markdownImg} 
            src={src} 
            alt={alt} 
            loading="lazy"
            referrerPolicy="no-referrer"
            {...props} 
        />
    ),
});


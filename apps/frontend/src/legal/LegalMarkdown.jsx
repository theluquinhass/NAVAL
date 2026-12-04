import { Fragment } from 'react'
import { parseBlocks, parseInline } from './markdown.js'

function Inline({ text }) {
    return parseInline(text).map((node, index) => {
        const key = `${node.type}-${index}`
        if (node.type === 'strong') return <strong key={key}><Inline text={node.text} /></strong>
        if (node.type === 'link') return <a key={key} href={node.href}>{node.text}</a>
        if (node.type === 'placeholder') return <mark key={key} className="legal-placeholder">{node.text}</mark>
        return <Fragment key={key}>{node.text}</Fragment>
    })
}

const HEADINGS = { 1: 'h1', 2: 'h2', 3: 'h3' }

// Renders the small Markdown subset of the legal documents as React elements
// (no innerHTML): headings, paragraphs, lists, tables, highlighted notes.
export default function LegalMarkdown({ source }) {
    return parseBlocks(source).map((block, index) => {
        const key = `block-${index}`
        if (block.type === 'heading') {
            const Tag = HEADINGS[block.level]
            return <Tag key={key} id={block.id}><Inline text={block.text} /></Tag>
        }
        if (block.type === 'list') {
            const Tag = block.ordered ? 'ol' : 'ul'
            return <Tag key={key}>{block.items.map((item, itemIndex) => <li key={itemIndex}><Inline text={item} /></li>)}</Tag>
        }
        if (block.type === 'note') {
            return <aside key={key} className="legal-note">{block.paragraphs.map((text, itemIndex) => <p key={itemIndex}><Inline text={text} /></p>)}</aside>
        }
        if (block.type === 'table') {
            return (
                <div key={key} className="legal-table">
                    <table>
                        <thead><tr>{block.header.map((cell, cellIndex) => <th key={cellIndex} scope="col"><Inline text={cell} /></th>)}</tr></thead>
                        <tbody>
                            {block.rows.map((row, rowIndex) => (
                                <tr key={rowIndex}>{row.map((cell, cellIndex) => <td key={cellIndex}><Inline text={cell} /></td>)}</tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )
        }
        return <p key={key}><Inline text={block.text} /></p>
    })
}

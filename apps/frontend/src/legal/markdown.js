// Parser for the Markdown subset used by the legal documents. Output is plain
// data rendered by LegalMarkdown.jsx as React elements, never as raw HTML.

const SAFE_HREF = /^(\/[^\s]*|https:\/\/[^\s]+|mailto:[^\s]+|#[\w-]+)$/

export function slugify(text) {
    return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

/**
 * Inline nodes: **bold**, [text](href) for safe hrefs only, and
 * [PREENCHER: ...] placeholders, which are highlighted.
 * @returns {{ type: 'text'|'strong'|'link'|'placeholder', text: string, href?: string }[]}
 */
export function parseInline(text) {
    const nodes = []
    const pattern = /\*\*(.+?)\*\*|\[(PREENCHER[^\]]*)\]|\[([^\]]+)\]\(([^)\s]+)\)/g
    let last = 0
    for (const match of text.matchAll(pattern)) {
        if (match.index > last) nodes.push({ type: 'text', text: text.slice(last, match.index) })
        if (match[1] !== undefined) nodes.push({ type: 'strong', text: match[1] })
        else if (match[2] !== undefined) nodes.push({ type: 'placeholder', text: `[${match[2]}]` })
        else if (SAFE_HREF.test(match[4])) nodes.push({ type: 'link', text: match[3], href: match[4] })
        else nodes.push({ type: 'text', text: match[3] })
        last = match.index + match[0].length
    }
    if (last < text.length) nodes.push({ type: 'text', text: text.slice(last) })
    return nodes
}

function splitRow(line) {
    return line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim())
}

/** Blocks: headings (#, ##, ###), paragraphs, - and 1. lists, > notes, | tables. */
export function parseBlocks(source) {
    const lines = source.replace(/\r\n/g, '\n').split('\n')
    const blocks = []
    let index = 0
    while (index < lines.length) {
        const line = lines[index]
        if (!line.trim()) { index += 1; continue }

        const heading = /^(#{1,3})\s+(.*)$/.exec(line)
        if (heading) {
            blocks.push({ type: 'heading', level: heading[1].length, text: heading[2].trim(), id: slugify(heading[2]) })
            index += 1
            continue
        }

        const listMatch = /^(\s*)(-|\d+\.)\s+/.exec(line)
        if (listMatch) {
            const ordered = listMatch[2] !== '-'
            const items = []
            while (index < lines.length && /^\s*(-|\d+\.)\s+/.test(lines[index])) {
                items.push(lines[index].replace(/^\s*(-|\d+\.)\s+/, '').trim())
                index += 1
            }
            blocks.push({ type: 'list', ordered, items })
            continue
        }

        if (line.startsWith('>')) {
            const paragraphs = [[]]
            while (index < lines.length && lines[index].startsWith('>')) {
                const content = lines[index].replace(/^>\s?/, '')
                if (content.trim()) paragraphs[paragraphs.length - 1].push(content.trim())
                else paragraphs.push([])
                index += 1
            }
            blocks.push({ type: 'note', paragraphs: paragraphs.filter((part) => part.length).map((part) => part.join(' ')) })
            continue
        }

        if (line.trim().startsWith('|')) {
            const rows = []
            while (index < lines.length && lines[index].trim().startsWith('|')) {
                rows.push(lines[index])
                index += 1
            }
            const [header, , ...body] = rows
            blocks.push({ type: 'table', header: splitRow(header), rows: body.map(splitRow) })
            continue
        }

        const paragraph = []
        while (index < lines.length && lines[index].trim() && !/^(#{1,3}\s|>|\||\s*(-|\d+\.)\s)/.test(lines[index])) {
            paragraph.push(lines[index].trim())
            index += 1
        }
        blocks.push({ type: 'paragraph', text: paragraph.join(' ') })
    }
    return blocks
}

(() => {
    if (typeof window.renderModelMarkdown === 'function') return;

    const stylesheet = new URL('../css/model-markdown.css', document.baseURI).href;
    if (![...document.querySelectorAll('link[rel="stylesheet"]')].some(link => link.href === stylesheet)) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = stylesheet;
        document.head.appendChild(link);
    }

    let parserReady;
    function loadParser() {
        if (!parserReady) {
            const library = window.markdownit ? Promise.resolve() : import('./markdown-it.min.js');
            parserReady = library.then(() => {
                const parser = window.markdownit({ html: false, breaks: true }).disable('image');
                const validLink = parser.validateLink;
                parser.validateLink = url => validLink(url) && !/^data:/i.test(url);
                parser.renderer.rules.link_open = (tokens, index, options, env, renderer) => {
                    tokens[index].attrSet('target', '_blank');
                    tokens[index].attrSet('rel', 'noopener noreferrer');
                    return renderer.renderToken(tokens, index, options);
                };
                return parser;
            });
        }
        return parserReady;
    }

    // Legacy health articles can be a single long paragraph. Preserve numbers,
    // explicit Markdown structure and punctuation; insert whitespace only.
    function readingText(source) {
        let fenced = false;
        return source.replace(/\r\n?/g,'\n').split('\n').map(line=>{
            if (/^\s*(?:~~~|\x60{3})/.test(line)) fenced=!fenced;
            if (fenced || /^\s*(?:#|>|[-+*]\s|\d+[.)]\s|\||~~~|\x60{3})/.test(line) ||
                line.includes('|') || line.includes('\x60') || line.includes('](')) return line;
            return line.replace(/([。！？；][”’」』]?)[ \t]*(?=(?:[一二三四五六七八九十]+、|[（(][一二三四五六七八九十\d]+[）)]|\d{1,2}[、.](?!\d)))/g,'$1\n\n')
                .split('\n\n').map(paragraph=>{
                    if (paragraph.length<105) return paragraph;
                    const pieces=[];
                    let start=0;
                    const sentences=/[。！？]+[”’」』）)]*|；/g;
                    for (const mark of paragraph.matchAll(sentences)) {
                        const end=mark.index+mark[0].length;
                        if (end-start>=65 && paragraph.length-end>=22) {
                            pieces.push(paragraph.slice(start,end));
                            start=end;
                        }
                    }
                    pieces.push(paragraph.slice(start));
                    return pieces.join('\n\n');
                }).join('\n\n');
        }).join('\n');
    }
    window.renderModelMarkdown = (element, content) => {
        const raw = String(content ?? '');
        const text = element.classList.contains('reading') ? readingText(raw) : raw;
        element.textContent = text;
        return loadParser().then(parser => {
            if (element.textContent === text) {
                element.classList.add('model-markdown');
                element.innerHTML = parser.render(text);
            }
        }, () => {
            parserReady = null;
        });
    };
})();

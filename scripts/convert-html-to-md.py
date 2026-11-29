#!/usr/bin/env python3
"""Convertit le contenu HTML des 10 articles 2027 en Markdown (format des articles déjà publiés)."""
import json
from html.parser import HTMLParser


class HTMLToMarkdown(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out = []
        self._href = None
        self._list_type = None  # 'ul' | 'ol'
        self._ol_count = 0

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in ('h1', 'h2', 'h3'):
            self.out.append('#' * int(tag[1]) + ' ')
        elif tag == 'p':
            pass
        elif tag in ('strong', 'b'):
            self.out.append('**')
        elif tag in ('em', 'i'):
            self.out.append('*')
        elif tag == 'a':
            self._href = a.get('href', '')
            self.out.append('[')
        elif tag == 'ul':
            self._list_type = 'ul'
        elif tag == 'ol':
            self._list_type = 'ol'
            self._ol_count = 0
        elif tag == 'li':
            if self._list_type == 'ol':
                self._ol_count += 1
                self.out.append(f'\n{self._ol_count}. ')
            else:
                self.out.append('\n- ')
        elif tag == 'br':
            self.out.append('\n')

    def handle_endtag(self, tag):
        if tag in ('h1', 'h2', 'h3', 'p'):
            self.out.append('\n\n')
        elif tag in ('strong', 'b'):
            self.out.append('**')
        elif tag in ('em', 'i'):
            self.out.append('*')
        elif tag == 'a':
            self.out.append(f']({self._href})')
            self._href = None
        elif tag == 'ul':
            self.out.append('\n')
            self._list_type = None
        elif tag == 'ol':
            self.out.append('\n')
            self._list_type = None

    def handle_data(self, data):
        self.out.append(data)

    def get_markdown(self):
        md = ''.join(self.out)
        # Nettoyage : 3+ retours à la ligne -> 2 ; pas d'espace parasite autour des sauts
        import re
        md = re.sub(r'[ \t]+\n', '\n', md)
        md = re.sub(r'\n{3,}', '\n\n', md)
        md = md.strip()
        return md


def convert(html: str) -> str:
    p = HTMLToMarkdown()
    p.feed(html)
    return p.get_markdown()


if __name__ == '__main__':
    d = json.load(open('scripts/blog-posts-2027.json'))
    arts = d if isinstance(d, list) else d.get('posts', d.get('articles', []))
    for a in arts:
        a['content'] = convert(a['content'])
    json.dump(d, open('scripts/blog-posts-2027.json', 'w'), ensure_ascii=False, indent=2)
    print(f"✅ {len(arts)} articles convertis HTML -> Markdown")
    print()
    print("=== APERÇU article 1 ===")
    print(arts[0]['content'][:900])

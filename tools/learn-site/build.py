"""Build the JindoCloud learning site: handbook chapters + embedded Algorithm Lab experiments.
Source of truth for the text: the Claude Doc handbook (Simplified), exported to src/hans_full.md.
Traditional is converted (OpenCC s2hk + Lab terminology); English comes from src/en_full.md.
Outputs: dist/pages/learn/index.html (lab at ../lab/) and dist/artifact/index.html (lab at lab/)."""
import json, re, os, base64, markdown, opencc

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, 'src')

# chapter -> list of (lab id, where): 'diagram' replaces the doc's diagram placeholder,
# otherwise the lab box goes right before the heading that starts with that text
LABS = {
    'ch1': [('graph', 'diagram')],
    'ch2': [('queue', '2.3')],
    'ch3': [('search', '3.5')],
    'ch4': [('search', '4.6')],
    'ch5': [('cost', '5.3'), ('lift', '5.5')],
    'ch6': [('hung', '6.5')],
    'ch7': [('st', 'diagram')],
    'ch8': [('dead', 'diagram')],
    'ch9': [('kal', '9.4')],
    'ch10': [('homo', '10.5')],
    'ch11': [('exp', '11.4')],
}

# Simplified -> Traditional (HK) wording that matches the Lab's Traditional strings
HANT_FIX = [
    ('升降機大堂', '升降機大堂'), ('候梯廳', '升降機大堂'), ('轎廂', '機廂'), ('電梯', '升降機'),
    ('機器人', '機械人'), ('演算法', '算法'), ('算法', '演算法'),
    ('代碼', '程式碼'), ('程序', '程式'), ('模塊', '模組'), ('搜索', '搜尋'), ('實時', '即時'),
    ('攝像頭', '攝影機'), ('讓車處', '避車處'), ('圖像', '影像'), ('噪聲', '雜訊'),
    ('服務器', '伺服器'), ('默認', '預設'), ('屏幕', '螢幕'), ('大屏', '大螢幕'), ('軟件', '軟件'),
    ('信息', '資訊'), ('視頻', '影片'), ('打印', '列印'), ('變量', '變數'), ('鏈接', '連結'),
    ('文檔', '文件'), ('網絡', '網絡'), ('質量', '質量'), ('調用', '呼叫'), ('運行', '執行'),
    ('數據庫', '資料庫'), ('硬件', '硬件'), ('優化', '優化'), ('概率', '概率'), ('支持', '支援'),
    ('激光', '雷射'), ('傳感器', '感測器'), ('攝影機（CCTV）', '閉路電視（CCTV）'),
    ('牀', '床'), ('説', '說'), ('綫', '線'), ('爲', '為'), ('衞', '衛'),
]

UI = {
    'hans': {'site': 'JindoCloud 算法学习网站', 'toc': '目录', 'prev': '上一章', 'next': '下一章',
             'try': '动手试', 'open': '打开互动实验', 'close': '收起实验', 'newtab': '在新分页打开',
             'loading': '实验载入中…', 'sim': '所有数字均为教学假设值，不是实测结果。',
             'master': '规则以《JindoMed 技术文件 v3.1》为准。'},
    'hant': {'site': 'JindoCloud 演算法學習網站', 'toc': '目錄', 'prev': '上一章', 'next': '下一章',
             'try': '動手試', 'open': '打開互動實驗', 'close': '收起實驗', 'newtab': '在新分頁打開',
             'loading': '實驗載入中…', 'sim': '所有數字均為教學假設值，不是實測結果。',
             'master': '規則以《JindoMed 技術文件 v3.1》為準。'},
    'en': {'site': 'JindoCloud Algorithm Learning Site', 'toc': 'Contents', 'prev': 'Previous', 'next': 'Next',
           'try': 'Try it', 'open': 'Open the interactive lab', 'close': 'Hide the lab', 'newtab': 'Open in a new tab',
           'loading': 'Loading the lab…', 'sim': 'All numbers are teaching assumptions, not measurements.',
           'master': 'The JindoMed technical document v3.1 is the reference for every rule.'},
}
LAB_NOTE = {
    'hans': '在下面的实验里操作本节的例题：先在纸上写下你的预测，再动手验证。',
    'hant': '在下面的實驗裏操作本節的例題：先在紙上寫下你的預測，再動手驗證。',
    'en': 'Work through this section’s example in the lab below: write down your prediction first, then test it.',
}

s2hk = opencc.OpenCC('s2hk')


def to_hant(text):
    out = s2hk.convert(text)
    for a, b in HANT_FIX:
        out = out.replace(a, b)
    return out


def split_sections(md):
    md = re.sub(r'^\S.*· @Ray\s*$', '', md, count=1, flags=re.M)      # drop the doc's date/byline line
    parts = re.split(r'^## ', md, flags=re.M)
    title = parts[0].strip().lstrip('# ').strip()
    secs = []
    n = 0
    for p in parts[1:]:
        head, _, body = p.partition('\n')
        m = re.match(r'(第\s*(\d+)\s*章|Chapter\s+(\d+))', head)
        if m:
            sid = 'ch' + (m.group(2) or m.group(3))
        else:
            n += 1
            sid = ['intro', 'ex', 'refs'][min(n - 1, 2)]
        secs.append({'id': sid, 'title': head.strip().replace('\\*', '*'), 'md': body})
    return title, secs


def lab_box(lab_id):
    return f'\n\n<div class="labbox" data-lab="{lab_id}"></div>\n\n'


def place_labs(sec):
    md = sec['md']
    for lab_id, where in LABS.get(sec['id'], []):
        if where == 'diagram':
            md, k = re.subn(r'^\*(Diagram|示意图|示意圖)[:：].*$', lab_box(lab_id).strip(), md, count=1, flags=re.M)
            if not k:
                md = lab_box(lab_id) + md
        else:
            pat = re.compile(r'^### ' + re.escape(where) + r'\b', re.M)
            m = pat.search(md)
            md = md[:m.start()] + lab_box(lab_id) + md[m.start():] if m else md + lab_box(lab_id)
    sec['md'] = md


def md_to_html(md):
    # fenced latex -> display math for KaTeX
    md = re.sub(r'```latex\n(.*?)\n```', lambda m: '<div class="math">$$' + m.group(1).replace('<', '&lt;') + '$$</div>', md, flags=re.S)
    html = markdown.markdown(md, extensions=['tables', 'fenced_code', 'sane_lists', 'attr_list'])
    html = html.replace('<table>', '<div class="tw"><table>').replace('</table>', '</table></div>')
    html = re.sub(r'<a href="(https?://[^"]+)"', r'<a href="\1" target="_blank" rel="noopener"', html)
    # give h3 headings anchors
    def h3(m):
        txt = re.sub('<[^>]+>', '', m.group(1))
        num = re.match(r'(\d+\.\d+)', txt)
        aid = ('s' + num.group(1).replace('.', '-')) if num else ''
        return f'<h3 id="{aid}">{m.group(1)}</h3>' if aid else m.group(0)
    return re.sub(r'<h3>(.*?)</h3>', h3, html)


def build_lang(md):
    title, secs = split_sections(md)
    for s in secs:
        place_labs(s)
        s['html'] = md_to_html(s['md'])
        del s['md']
    return {'title': title, 'secs': secs}


def main():
    hans_md = open(os.path.join(SRC, 'hans_full.md'), encoding='utf-8').read()
    data = {'hans': build_lang(hans_md), 'hant': build_lang(to_hant(hans_md))}
    en_path = os.path.join(SRC, 'en_full.md')
    if os.path.exists(en_path):
        data['en'] = build_lang(open(en_path, encoding='utf-8').read())
    logo = open(os.path.join(ROOT, '..', 'algorithm-lab', 'logo.b64')).read().strip()
    tpl = open(os.path.join(ROOT, 'template.html'), encoding='utf-8').read()
    for name, lab_path in [('pages/learn', '../lab/index.html'), ('artifact', 'lab/index.html')]:
        out = (tpl.replace('/*DATA*/{}', json.dumps(data, ensure_ascii=False))
                  .replace('/*UI*/{}', json.dumps(UI, ensure_ascii=False))
                  .replace('/*NOTE*/{}', json.dumps(LAB_NOTE, ensure_ascii=False))
                  .replace('__LAB__', lab_path).replace('__LOGO__', logo))
        d = os.path.join(ROOT, 'dist', name)
        os.makedirs(d, exist_ok=True)
        open(os.path.join(d, 'index.html'), 'w', encoding='utf-8').write(out)
        print(name, len(out.encode()), 'bytes', 'langs:', list(data))


if __name__ == '__main__':
    main()

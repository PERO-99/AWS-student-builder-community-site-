import os, re
for f in os.listdir('.'):
    if f.endswith('.html'):
        with open(f, 'r', encoding='utf-8') as file:
            content = file.read()
        
        # Replace the hardcoded divs with classed divs
        content = content.replace(
            '<div>\n        <div style="font-weight:700; letter-spacing:1px; line-height:1.2; color:white; font-size:15px;">AWS Rungta University</div>\n        <div style="font-size:10px; color:var(--text-muted, #8b949e); text-transform:uppercase; letter-spacing:1px; margin-top:2px;">Student Builder Group</div>\n      </div>',
            '<div class="nav-brand-text">\n        <div style="font-weight:700; letter-spacing:1px; line-height:1.2; color:white; font-size:15px;" class="nav-brand-title">AWS Rungta University</div>\n        <div style="font-size:10px; color:var(--text-muted, #8b949e); text-transform:uppercase; letter-spacing:1px; margin-top:2px;" class="nav-brand-sub">Student Builder Group</div>\n      </div>'
        )
        content = content.replace(
            '<div>\n            <div style="font-weight:700; letter-spacing:1px; line-height:1.2; color:white; font-size:15px;">AWS Rungta University</div>\n            <div style="font-size:10px; color:var(--text-muted, #8b949e); text-transform:uppercase; letter-spacing:1px; margin-top:2px;">Student Builder Group</div>\n          </div>',
            '<div class="nav-brand-text">\n            <div style="font-weight:700; letter-spacing:1px; line-height:1.2; color:white; font-size:15px;" class="nav-brand-title">AWS Rungta University</div>\n            <div style="font-size:10px; color:var(--text-muted, #8b949e); text-transform:uppercase; letter-spacing:1px; margin-top:2px;" class="nav-brand-sub">Student Builder Group</div>\n          </div>'
        )
        
        css_to_add = '''
@media(max-width:640px) {
  .nav-brand-sub { display: none !important; }
  .nav-brand-title { font-size: 13px !important; letter-spacing: 0px !important; }
  .nav-logo svg { width: 16px !important; height: 16px !important; }
  .nav-logo > div:first-child { width: 28px !important; height: 28px !important; margin-right: 8px !important; }
  .nav-logo { gap: 6px !important; }
  .nav-inner { padding: 12px 16px !important; }
}
'''
        if 'nav-brand-sub { display: none !important; }' not in content:
            content = content.replace('</style>', css_to_add + '</style>')

        with open(f, 'w', encoding='utf-8') as file:
            file.write(content)

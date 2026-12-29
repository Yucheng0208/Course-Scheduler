# 把 lang/zh.txt 與各語言的逐行翻譯合成 web/lang/*.js。用法：python3 tools/langpack.py
import json,os,re
d=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'); zh=open(d+'/lang/zh.txt',encoding='utf-8').read().split('\n')[:-1]
for l in ['zh-CN','en','vi','hi']:
    f=f'{d}/lang/{l}.txt'
    if not os.path.exists(f): print('缺少',l); continue
    t=open(f,encoding='utf-8').read().split('\n')[:-1]; assert len(t)==len(zh),(l,len(t),len(zh)); m={}
    for i,(a,b) in enumerate(zip(zh,t)):
        assert sorted(re.findall(r'\{\d\}',a))==sorted(re.findall(r'\{\d\}',b)),(l,i+1); a=a.lstrip('#')
        if a in m and m[a]!=b: continue  # 同字以第一次出現為準
        m[a]=b
    open(f'{d}/web/lang/{l}.js','w',encoding='utf-8').write(f'(window.LANGPACK=window.LANGPACK||{{}})[{json.dumps(l)}]={json.dumps(m,ensure_ascii=False,indent=0)};\n'); print(l,len(m))

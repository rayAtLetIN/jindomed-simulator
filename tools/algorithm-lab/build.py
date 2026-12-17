import json, opencc, importlib.util
spec=importlib.util.spec_from_file_location('s','strings.py'); m=importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
cc=opencc.OpenCC('t2s')
fix={'就能令':'就能使','杂讯':'噪声','量测':'测量','影像':'图像','会令':'会使','可能令':'可能使','，令':'，使','令病床':'使病床','升降机大堂':'候梯厅','升降机':'电梯','机厢':'轿厢','避车处':'让车处','镜头':'摄像头','闭路电视（CCTV）':'监控摄像头（CCTV）','机械人':'机器人','每程':'每趟','来回周期':'往返周期','交并比':'交并比','演算法':'算法','程式':'程序','模组':'模块','甚么':'什么','搜寻':'搜索','摄影机':'摄像头','即时':'实时','重设':'重置','点算':'统计'}
out={}
for k,(en,ht) in m.S.items():
    hs=cc.convert(ht)
    for a,b in fix.items(): hs=hs.replace(a,b)
    out[k]={'en':en,'hant':ht,'hans':hs}
t=open('template.html').read().replace('/*I18N*/{}', json.dumps(out,ensure_ascii=False))
open('index.html','w').write(t)
print(len(t))

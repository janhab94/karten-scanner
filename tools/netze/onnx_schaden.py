# Speichert das Netz aus lerne_schaden.py. Aufruf: onnx_schaden.py <Netz.pkl> ../../data/damage.onnx
import sys,pickle,numpy as np,onnx
from onnx import helper as H,numpy_helper as N,TensorProto as T
from lerne_schaden import PLAN
p=pickle.load(open(sys.argv[1],'rb'));nodes=[];init=[]
def conv(x,n,s,d,k):
    for a in'wb':init.append(N.from_array(np.asarray(p[a+n],np.float32),a+n))
    q=d*(k//2);nodes.append(H.make_node('Conv',[x,'w'+n,'b'+n],['c'+n],strides=[s,s],pads=[q]*4,dilations=[d,d],kernel_shape=[k,k]));return 'c'+n
h='x'
for n,i,o,k,s,d in PLAN:
    nodes.append(H.make_node('Relu',[conv(h,n,s,d,k)],['r'+n]))
    if n in'dfghi':nodes.append(H.make_node('Add',[h,'r'+n],['h'+n]));h='h'+n
    else:h='r'+n
nodes.append(H.make_node('Identity',[conv(h,'z',1,1,1)],['y']))
m=H.make_model(H.make_graph(nodes,'schaden',[H.make_tensor_value_info('x',T.FLOAT,[1,6,656,480])],[H.make_tensor_value_info('y',T.FLOAT,[1,3,82,60])],init),opset_imports=[H.make_opsetid('',17)],ir_version=8)
onnx.checker.check_model(m);onnx.save(m,sys.argv[2])

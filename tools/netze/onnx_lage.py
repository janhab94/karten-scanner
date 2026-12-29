# netz.pkl -> edge.onnx
import pickle,numpy as np,onnx
from onnx import helper as h,numpy_helper as nh,TensorProto as T
p={k:np.asarray(v,np.float32) for k,v in pickle.load(open('netz.pkl','rb')).items()};I=[];N=[]
def c(name,a):I.append(nh.from_array(a,name));return name
x='x'
for i in range(5):
    N+=[h.make_node('Conv',[x,c(f'w{i}',p[f'w{i}']),c(f'b{i}',p[f'b{i}'])],[f'c{i}'],pads=[1]*4,kernel_shape=[3,3]),h.make_node('Relu',[f'c{i}'],[f'e{i}']),h.make_node('MaxPool',[f'e{i}'],[f'p{i}'],kernel_shape=[2,2],strides=[2,2])];x=f'p{i}'
N+=[h.make_node('Flatten',[x],['f']),h.make_node('Gemm',['f',c('d',p['d']),c('db',p['db'])],['g']),h.make_node('Relu',['g'],['k']),h.make_node('Gemm',['k',c('o',p['o']),c('ob',p['ob'])],['y'])]
g=h.make_graph(N,'edge',[h.make_tensor_value_info('x',T.FLOAT,['n',3,128,96])],[h.make_tensor_value_info('y',T.FLOAT,['n',8])],I)
m=h.make_model(g,opset_imports=[h.make_opsetid('',17)]);m.ir_version=8;onnx.checker.check_model(m);onnx.save(m,'edge.onnx')

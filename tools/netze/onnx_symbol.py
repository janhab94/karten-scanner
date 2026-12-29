# stand.pkl -> setsign.onnx
import pickle,json,numpy as np,onnx
from onnx import helper as h,numpy_helper as nh,TensorProto as T
p,_,n=pickle.load(open('stand.pkl','rb'));p={k:np.asarray(v,np.float32) for k,v in p.items()}
I=[];N=[]
def c(name,a):I.append(nh.from_array(a,name));return name
c('sh',np.array([-1,1,64,64]));x='r';N.append(h.make_node('Reshape',['x','sh'],['r']))
for i in range(4):
    N+=[h.make_node('Conv',[x,c(f'w{i}',p[f'w{i}']),c(f'b{i}',p[f'b{i}'])],[f'c{i}'],pads=[1]*4,kernel_shape=[3,3]),h.make_node('Relu',[f'c{i}'],[f'e{i}']),h.make_node('MaxPool',[f'e{i}'],[f'p{i}'],kernel_shape=[2,2],strides=[2,2])];x=f'p{i}'
N+=[h.make_node('Reshape',[x,c('s2',np.array([-1,4,1,1024]))],['f']),h.make_node('MatMul',['f',c('d',p['d'])],['m']),h.make_node('Add',['m',c('db',p['db'][:,None,:])],['a']),h.make_node('Relu',['a'],['g']),
 h.make_node('Reshape',['g',c('s3',np.array([-1,160]))],['q']),h.make_node('Gemm',['q',c('o',p['o']),c('ob',p['ob'])],['z']),h.make_node('LogSoftmax',['z'],['y'],axis=1)]
g=h.make_graph(N,'setsign',[h.make_tensor_value_info('x',T.FLOAT,['n',4,64,64])],[h.make_tensor_value_info('y',T.FLOAT,['n',p['ob'].shape[0]])],I)
m=h.make_model(g,opset_imports=[h.make_opsetid('',17)]);m.ir_version=8;onnx.checker.check_model(m);onnx.save(m,'setsign.onnx');print('Schritte',n)

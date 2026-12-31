"""Seats a gangster on a bike and exports both as one model: the Urubus of the desert. Without a window:

  blender -b --factory-startup -P art/desert/ride.py -- <gangster> <id> <bike.glb> [picture folder]

  blender ... -- spike urubu_01 moto_004.glb
  blender ... -- looter urubu_02 moto_004.glb

The bike is "Moto 004" by Nive (CC BY 4.0, link in the README), not in the repository: 57,820 triangles, 7,000 after this.
The rider is one of public/3D/enemies, without his gun. He never gets off, so there is no skeleton in the result."""
import os
import bpy, sys, math, bmesh
from mathutils import Vector,Matrix,Quaternion
who, name, source, *pictures = sys.argv[sys.argv.index('--') + 1:]
GAME = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
BIKE_TRIANGLES = 7000
TEXTURE = 512  # px
source = os.path.abspath(source)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
up=lambda:bpy.context.view_layer.update()
bpy.ops.import_scene.gltf(filepath=os.path.join(GAME, 'public/3D/enemies', who + '.glb'))
arm=bpy.data.objects['Soldier']; body=bpy.data.objects[who]
bpy.data.objects.remove(bpy.data.objects['Icosphere'])
arm.animation_data_clear()
for b in arm.pose.bones: b.matrix_basis=Matrix()
# drop the gun
bm=bmesh.new();bm.from_mesh(body.data)
gi=[i for i,m in enumerate(body.data.materials) if m.name.startswith('VM_gun')]
dl=bm.verts.layers.deform.active;hand=body.vertex_groups['RightHand'].index
ne=[i for i,m in enumerate(body.data.materials) if m.name.startswith('soldier_neon')]
bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.material_index in gi or (f.material_index in ne and all(v[dl].get(hand,0)>.5 for v in f.verts))],context='FACES');bm.to_mesh(body.data)
up()
P=arm.pose.bones
W=lambda n:arm.matrix_world@P[n].head
# bike: +X front -> -Y, K m per unit
before=set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=source)
new=[o for o in bpy.data.objects if o not in before]; ms=[o for o in new if o.type=='MESH']
K=0.0466
M=Matrix.Rotation(-math.pi/2,4,'Z')@Matrix.Scale(K,4)@Matrix.Translation((0,0,.1))
for o in ms: o.data.transform(M@o.matrix_world); o.parent=None; o.matrix_world=Matrix()
for o in new:
    if o.type!='MESH': bpy.data.objects.remove(o)
bpy.ops.object.select_all(action='DESELECT')
for o in ms:o.select_set(True)
bpy.context.view_layer.objects.active=ms[0];bpy.ops.object.join();bike=bpy.context.object
bm=bmesh.new();bm.from_mesh(bike.data);bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-5)
bm.to_mesh(bike.data)
n0=sum(len(p.vertices)-2 for p in bike.data.polygons)
d=bike.modifiers.new('d','DECIMATE');d.ratio=BIKE_TRIANGLES/n0
dg=bpy.context.evaluated_depsgraph_get();e=bike.evaluated_get(dg).to_mesh();print('TRIS',n0,'->',sum(len(p.vertices)-2 for p in e.polygons))
pt=lambda x,y,z:M@Vector((x,y,z))
def turn(n,q):  # world rotation around its head
    b=P[n];h=W(n);m=arm.matrix_world@b.matrix
    b.matrix=arm.matrix_world.inverted()@(Matrix.Translation(h)@q.to_matrix().to_4x4()@Matrix.Translation(-h)@m);up()
def aim(n,child,to):
    turn(n,(W(child)-W(n)).rotation_difference(to-W(n)))
def ik(a,b,c,to,pole):
    A=W(a);l1=(W(b)-A).length;l2=(W(c)-W(b)).length;v=to-A;D=min(v.length,(l1+l2)*.995);v.normalize()
    x=(l1*l1-l2*l2+D*D)/(2*D);h=math.sqrt(max(0,l1*l1-x*x));p=(pole-v*pole.dot(v)).normalized()
    aim(a,b,A+v*x+p*h);aim(b,c,A+v*D)
    print('IK',c,'miss',round((W(c)-to).length,3),'reach',round(v.length,2))
seat=pt(1.5,0,18.3)
b=P['Waist'];m=arm.matrix_world@b.matrix;m.translation=seat+Vector((0,0,.12));b.matrix=arm.matrix_world.inverted()@m;up()
R=lambda deg:Quaternion((1,0,0),math.radians(deg)) # + pitches towards -Y
turn('Waist',R(14));turn('Spine',R(14));turn('Chest',R(8));turn('Neck',R(-10));turn('Head',R(-16))
for s,k in(('Left',1),('Right',-1)):
    ankle=pt(3.2,4.6*k,9.9)
    ik(s+'UpLeg',s+'Leg',s+'Foot',ankle,Vector((.35*k,-1,.5)))
    grip=pt(15.2,8.3*k,25.6)
    ik(s+'Arm',s+'ForeArm',s+'Hand',grip+Vector((0,.085,.035)),Vector((.8*k,.4,-.5)))
    # hand points forward and a little down
    h=arm.matrix_world@P[s+'Hand'].matrix; turn(s+'Hand',(h.to_3x3()@Vector((0,1,0))).rotation_difference(Vector((0,-1,-.25))))
    foot=arm.matrix_world@P[s+'Foot'].matrix; turn(s+'Foot',(foot.to_3x3()@Vector((0,1,0))).rotation_difference(Vector((0.05*k,-1,-.45))))
# one mesh, as he sits there
bpy.ops.object.select_all(action='DESELECT')
for o in (body, bike):
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target='MESH')
    o.select_set(True)
body.parent = None
bpy.ops.object.select_all(action='DESELECT')
for o in (body, bike):
    o.select_set(True)
bpy.context.view_layer.objects.active = bike
bpy.ops.object.transform_apply()
bpy.ops.object.join()
bike.name = bike.data.name = name
bike.vertex_groups.clear()
bpy.data.objects.remove(arm)
for i in bpy.data.images:
    if max(i.size) > TEXTURE:
        k = TEXTURE / max(i.size)
        i.scale(max(1, int(i.size[0] * k)), max(1, int(i.size[1] * k)))
bike.select_set(True)
low = min(v.co.z for v in bike.data.vertices)
bike.data.transform(Matrix.Translation((0, 0, -low)))
size = [round(max(v.co[a] for v in bike.data.vertices) - min(v.co[a] for v in bike.data.vertices), 2) for a in range(3)]
print('RIDER', name, size, sum(len(p.vertices) - 2 for p in bike.data.polygons), [m.name for m in bike.data.materials])
bpy.ops.export_scene.gltf(filepath=os.path.join(GAME, 'public/3D/desert', name + '.glb'), use_selection=True, export_image_format='WEBP', export_draco_mesh_compression_enable=True, export_animations=False, export_skins=False, export_vertex_color='NONE')
if not pictures:
    sys.exit()
w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True
bg=next(n for n in w.node_tree.nodes if n.type=='BACKGROUND');bg.inputs[0].default_value=(.42,.44,.5,1)
l=bpy.data.objects.new('l',bpy.data.lights.new('l','SUN'));l.data.energy=3.5;l.rotation_euler=(.7,-.5,.3);sc.collection.objects.link(l)
bpy.ops.mesh.primitive_plane_add(size=200);fm=bpy.data.materials.new('f');fm.use_nodes=True;next(n for n in fm.node_tree.nodes if n.type=='BSDF_PRINCIPLED').inputs['Base Color'].default_value=(.23,.21,.18,1);bpy.context.object.data.materials.append(fm)
cam=bpy.data.objects.new('c',bpy.data.cameras.new('c'));cam.data.lens=60;sc.collection.objects.link(cam);sc.camera=cam
sc.render.engine='CYCLES';sc.cycles.samples=8;sc.render.resolution_x=700;sc.render.resolution_y=600;sc.render.threads_mode='FIXED';sc.render.threads=2
c=pt(9,0,17)
for n,v in dict(side=(-1,-.0,.08),front=(-.7,-1,.3)).items():
    v=Vector(v).normalized();cam.location=c+v*4.6;cam.rotation_euler=(-v).to_track_quat('-Z','Y').to_euler()
    sc.render.filepath=f'{pictures[0]}/{name}_{n}.png';bpy.ops.render.render(write_still=True)

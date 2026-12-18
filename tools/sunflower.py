"""blender --background --factory-startup --python-exit-code 1 --python tools/sunflower.py"""
import base64
from math import sin, cos, tau, sqrt
from pathlib import Path
import random
import struct
import bpy
from mathutils import Vector


# Author in game coordinates, rotate into Blender's Z-up frame at the mesh
# boundary. A single smooth mesh keeps all of the colours in one material.
rng = random.Random(10317)
verts, ink, faces = [], [], []
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
C = Vector((.067, 1.67, .19))
N = Vector((0, .38, .925)).normalized()
V = N.cross(X)


def pt(p, colour, peel=0):
    verts.append((p.x, -p.z, p.y))
    ink.append((*bytes.fromhex(colour), peel))
    return len(verts)-1


def sheet(rows):
    for a, b in zip(rows, rows[1:]):
        for j in range(len(a)-1):
            faces.extend([(a[j], b[j], a[j+1]), (b[j], b[j+1], a[j+1])])


def ring(p, x, y, r, steps, color):
    return [pt(p+(x*cos(i*tau/steps)+y*sin(i*tau/steps))*r, color) for i in range(steps)]


def seam(rows):
    sheet([row+[row[0]] for row in rows])


def stalk(t):
    return Vector((.079*sin(2.23*t), 1.76*t-.09, .19*t**5))


seam([ring(stalk(t), X, Z, .036-.016*t, 7, '4a6b24' if t<.67 else '739333')
      for t in (0, .26, .48, .64, .78, .9, .96, 1)])
for i in range(8):
    # Long curved petioles alternate on the stem by the golden angle.
    t=.19+.094*i
    a=2.399963*i+.63
    d=X*cos(a)+Z*sin(a)
    side=X*sin(a)-Z*cos(a)
    origin=stalk(t)
    start=origin+d*.09+Y*.068
    seam([ring(origin, side, Y, .015, 4, '4d6425'),ring(start, side, Y, .01, 4, '859636')])
    rows=[]
    for j,width in enumerate((.05,.74,.98,.86,.78,.44,.04)):
        u=j/6
        center=start+d*(u*(.49-.21*t))+Y*(.115*sin(u*3.25)-.086*u)
        rows.append([pt(center+side*(.149*s*width)+Y*(.034*abs(s)*width+.023*u*s),
                        ('437826','669532','96b739','78a12c','457220')[k])
                     for k,s in enumerate((-1,-.13,0,.13,1))])
    sheet(rows)

# Green receptacle and pointed sepals under the rays.
seam([ring(C+N*y, X, -V, r, 16, colour) for y,r,colour in
      [(-.085,.03,'516727'),(-.06,.108,'729434'),(-.021,.166,'86a43a')]])
for i in range(14):
    a=tau*i/14
    d=X*cos(a)+V*sin(a)
    s=V*cos(a)-X*sin(a)
    p=C+d*.091-N*.062
    v=pt(p-s*.042,'4b7422')
    pt(p+s*.042,'79982e')
    pt(p+d*.14-N*.024,'7caa39')
    faces.append((v,v+1,v+2))

# Folded spoon-shaped rays. The second whorl sits forward of the first.
# Curvature and the irregular notched margins keep the silhouette legible.
for layer,count in enumerate((19,15)):
    for i in range(count):
        a=tau*(i+.47*layer)/count+rng.uniform(-.04,.04)
        d=X*cos(a)+V*sin(a)
        s=V*cos(a)-X*sin(a)
        length=rng.uniform(.209,.266)-layer*.034
        curl=rng.uniform(-.068,.039)+layer*.023
        twist=rng.uniform(-.32,.32)
        rows=[]
        for j,width in enumerate((.35,.89,1,.73,.13)):
            u=j/4
            center=C+d*(.128+u*length)+N*(.03*layer-.019+.033*sin(3.21*u)+curl*u*u)
            rows.append([pt(center+s*(.058*q*width+.024*twist*u)+N*(.014*abs(q)*width+twist*u*.05*q),
                            ('bd4e08','e68511','ffc22e','ffda49','fff19a')[j] if q==0 else
                            ('b74708','fa9b12','ffd235','ffe875','ffdc59')[j], 1)
                         for q in (-1,0,1)])
        sheet(rows)

# Domed disc and two visible Fibonacci spiral families of individual seeds.
seam([ring(C+N*y,X,V,r,20,col) for y,r,col in
      [(.075,.008,'6c390e'),(.06,.082,'522716'),(.045,.13,'7e421f'),(.003,.157,'c97913')]])
for i in range(89):
    r=.141*sqrt(i/89)
    a=2.399963*i
    p=C+r*(cos(a)*X+sin(a)*V)+N*(.076-1.84*r*r)
    col='ffaf25' if i>=68 else rng.choice(('9f5c1d','8a4818','5a2b12','612c0b'))
    v=ring(p,X,V,.013,3,'482211')
    cap=pt(p+.014*N,col)
    for j in range(3):
        faces.append((v[j],v[(j+1)%3],cap))

mesh=bpy.data.meshes.new('Solstice')
mesh.from_pydata(verts,[],faces)
assert not mesh.validate(verbose=True)
obj=bpy.data.objects.new(mesh.name,mesh)
bpy.context.collection.objects.link(obj)
paint=mesh.color_attributes.new(name='Pigment', type='BYTE_COLOR', domain='POINT')
for i,rgba in enumerate(ink):
    paint.data[i].color_srgb=tuple(v/255 for v in rgba[:3])+(1.,)
for f in mesh.polygons:
    f.use_smooth=True
mesh.update()
mesh.calc_loop_triangles()
assert len(mesh.loop_triangles)<1850
raw=bytearray()
for i,v in enumerate(mesh.vertices):
    p,n=v.co,v.normal
    assert n.length>.99
    rgb=[round(c*255) for c in paint.data[i].color_srgb[:3]]
    raw.extend(struct.pack('<3h3b4B',*(round(q*8192) for q in (p.x,p.z,-p.y)),
                           *(round(q*127) for q in (n.x,n.z,-n.y)),*rgb,ink[i][3]))
for tri in mesh.loop_triangles:
    raw.extend(struct.pack('<3H',*tri.vertices))
out=Path(__file__).resolve().parents[1]/'src'/'sunflower-model.js'
text='// Blender source in tools/sunflower.py. 13 bytes per vertex, then u16 triangles.\n'
text+=f'export const center=[{C.x:.4f},{C.y:.4f},{C.z:.4f}], count={len(mesh.vertices)};\n'
text+='export const mesh="'+base64.b64encode(raw).decode()+'";\n'
out.write_text(text,encoding='ascii')
print(f'Sunflower · {len(mesh.vertices)} vertices · {len(mesh.loop_triangles)} triangles · {len(raw)} bytes')

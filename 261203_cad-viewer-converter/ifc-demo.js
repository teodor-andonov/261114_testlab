// Two specimen rows in metres (Rhino file units are millimetres).
// Generated locally with rhino3dm; no Revit, network or licensed sample assets.
const p=(X,Y,Z)=>({X,Y,Z});
const classes={Wall:"IfcWall",Slab:"IfcSlab",Beam:"IfcBeam",Column:"IfcColumn",Door:"IfcDoor",Window:"IfcWindow",Roof:"IfcRoof",Railing:"IfcRailing",Footing:"IfcFooting",Panel:"IfcPlate",Module:"IfcBuildingElementProxy",Geometry:"IfcBuildingElementProxy"};
const keys={category:"ifc_class",subclass:"ifc_predefinedType",system:"ifc_family",configuration:"ifc_type",identifier:"ifc_tag",label:"ifc_name",finish:"ifc_material",storey:"ifc_storey",elevation_m:"ifc_storeyElevation",external:"ifc_Pset_WallCommon.IsExternal",host:"ifc_host",representation:"ifc_geometry"};
const del=x=>x?.delete?.();
export function makeIFCDemo(r){
 const doc=new r.File3dm();doc.settings.modelUnitSystem=r.UnitSystem.Millimeters;
 const layers=doc.layers,geometryLayer=layers.addLayer("01 Geometry specimens",{r:100,g:110,b:125,a:255}),bimLayer=layers.addLayer("02 BIM specimens",{r:170,g:145,b:115,a:255});
 let index=0;
 function add(name,geometry,attrs={},row=0){const a=new r.ObjectAttributes();a.name=name;a.layerIndex=row?bimLayer:geometryLayer;for(const [k,v] of Object.entries({label:name,identifier:(row?"B":"G")+"-"+String(++index).padStart(3,"0"),category:"Geometry",revision:"1",checked:"true",demo_label:name,...attrs}))a.setUserString(keys[k]||k,String(k==="category"?classes[v]:v));try{const id=doc.objects.add(geometry,a);if(!id||/^0{8}-0{4}-0{4}-0{4}-0{12}$/.test(id))throw Error("Could not add "+name);return id;}finally{del(a);del(geometry);}}
 function box(x,y,z,w,d,h){const bounds=new r.BoundingBox(p(x,y,z),p(x+w,y+d,z+h));try{return r.Brep.createFromBox(bounds);}finally{del(bounds);}}
 function patch(x,y,curved){const s=r.NurbsSurface.create(3,false,3,2,3,2);try{[0,0,1,1].forEach((v,i)=>s.knotsU.set(i,v));[0,1].forEach((v,i)=>s.knotsV.set(i,v));for(let u=0;u<3;u++)for(let v=0;v<2;v++)s.points.setPoint(u,v,p(x+u*600,y+v*1000,curved&&u===1?500:0));return r.Brep.createFromSurface(s);}finally{del(s);}}
 function quadMesh(x,y){const m=new r.Mesh(),vs=m.vertices,fs=m.faces;try{for(const q of [[0,0,0],[1000,0,0],[1000,800,0],[0,800,0],[0,0,600],[1000,0,600],[1000,800,600],[0,800,600]])vs.add(x+q[0],y+q[1],q[2]);for(const q of [[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]])fs.addFace(...q);return m;}finally{del(vs);del(fs);}}
 try{
 const pitch=5000,at=i=>i*pitch;
 add("01 Point",new r.Point(p(at(0)+500,500,0)));
 add("02 Point cloud",new r.PointCloud([p(at(1),0,0),p(at(1)+500,500,300),p(at(1)+1000,0,600),p(at(1)+500,1000,0)]));
 add("03 Line",new r.LineCurve(p(at(2),0,0),p(at(2)+1200,800,500)));
 add("04 NURBS curve",r.NurbsCurve.create(false,2,[p(at(3),0,0),p(at(3)+600,600,800),p(at(3)+1200,1000,0)]));
 add("05 Planar surface",patch(at(4),0,false));
 add("06 Curved surface",patch(at(5),0,true));
 add("07 Box B-rep",box(at(6),0,0,1200,1000,800));
 const circle=r.Circle.create(p(at(7)+600,600,0),500),cylinder=r.Cylinder.create(circle,1200);
 add("08 Curved solid / cylinder",r.Brep.createFromCylinder(cylinder,true,true));
 add("09 Sphere",r.Sphere.toBrep(r.Sphere.create(p(at(8)+600,600,600),500)));
 add("10 Quad mesh",quadMesh(at(9),0));
 const y=4400,bim=[
 ["Wall","Basic Wall","W200",4400,200,2800,"Concrete","SOLIDWALL"],
 ["Wall","Basic Wall","W200",4400,200,2800,"Concrete","SOLIDWALL"],
 ["Wall","Basic Wall","W300",4400,300,2800,"Concrete","SOLIDWALL"],
 ["Slab","Floor","S200",1600,1300,200,"Concrete","FLOOR"],
 ["Beam","Rectangular Beam","B300",1800,300,400,"Concrete","BEAM"],
 ["Column","Rectangular Column","C400",400,400,1800,"Concrete","COLUMN"],
 ["Door","Single Door","D900",900,100,1800,"Timber","DOOR"],
 ["Window","Fixed Window","W1200",1200,100,1000,"Glass","WINDOW"],
 ["Roof","Flat Roof","R200",1600,1300,200,"Concrete","FLAT_ROOF"],
 ["Railing","Guardrail","G100",1700,100,1000,"Steel","GUARDRAIL"],
 ["Footing","Pad Footing","F1000",1000,1000,400,"Concrete","PAD_FOOTING"],
 ["Panel","Facade Panel","A",1100,120,1100,"Aluminium","CURTAIN_PANEL"],
 ["Panel","Facade Panel","A",1100,120,1100,"Aluminium","CURTAIN_PANEL"],
 ["Panel","Facade Panel","B",1500,160,1100,"Aluminium","CURTAIN_PANEL"],
 ["Module","Custom Module","M1",1200,900,700,"Steel","NOTDEFINED"],
 ["Module","Custom Module","M1",1200,900,700,"Steel","NOTDEFINED"]
 ];
 bim.forEach(([category,system,configuration,w,d,h,finish,subclass],i)=>{const mark=category.toUpperCase().slice(0,3)+"-"+String(i+1).padStart(2,"0"),name=system+" / "+configuration+" / "+String(i+1).padStart(2,"0"),attrs={category,system,configuration,finish,subclass,label:mark,demo_label:system+" · "+configuration,storey:"Level 01",elevation_m:"0",width_mm:d,cost_code:category+"-"+configuration,revision:String(i%3+1),checked:i%2?"false":"true",...(category==="Wall"?{external:"true",...(i===2?{representation:"Brep"}:{})}:{}),...(["Door","Window"].includes(category)?{host:"B-011"}:{})};const x=category==="Door"?at(0)+450:category==="Window"?at(0)+2300:at(i),yy=["Door","Window"].includes(category)?y+50:y,z=category==="Window"?1000:0;add(name,box(x,yy,z,w,d,h),attrs,1);});
 const opt=new r.File3dmWriteOptions();try{opt.version=8;return doc.toByteArray(opt);}finally{del(opt);}
 }finally{del(layers);del(doc);}
}

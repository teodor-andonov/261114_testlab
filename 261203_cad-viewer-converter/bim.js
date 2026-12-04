// IFC4X3_ADD2 semantic mapping; explicit, validated allow-list, no Revit API.
const common=(category,values,extra=0)=>({category,values:values.split(" "),extra});
export const CLASSES={
 IfcWall:common("Walls","SOLIDWALL STANDARD POLYGONAL SHEAR MOVABLE PARAPET PARTITIONING PLUMBING ELEMENTEDWALL RETAININGWALL"),
 IfcSlab:common("Floors / Roofs","FLOOR ROOF LANDING BASESLAB"),
 IfcBeam:common("Structural Framing","BEAM JOIST LINTEL"),
 IfcColumn:common("Columns / Structural Columns","COLUMN PILASTER"),
 IfcMember:common("Structural Framing","MEMBER BRACE CHORD MULLION POST"),
 IfcPlate:common("Curtain Panels / Generic Models","CURTAIN_PANEL SHEET"),
 IfcDoor:common("Doors","DOOR GATE TRAPDOOR",4),
 IfcWindow:common("Windows","WINDOW SKYLIGHT LIGHTDOME",4),
 IfcRoof:common("Roofs","FLAT_ROOF SHED_ROOF GABLE_ROOF HIP_ROOF"),
 IfcCovering:common("Ceilings / Floors","CEILING FLOORING CLADDING ROOFING INSULATION MEMBRANE"),
 IfcRailing:common("Railings","HANDRAIL GUARDRAIL BALUSTRADE"),
 IfcFooting:common("Structural Foundations","PAD_FOOTING STRIP_FOOTING PILE_CAP"),
 IfcPile:common("Structural Foundations","BORED DRIVEN"),
 IfcBuildingElementProxy:common("Generic Models",""),
 IfcCurtainWall:common("Curtain Walls",""),
 IfcStair:common("Stairs","STRAIGHT_RUN_STAIR TWO_STRAIGHT_RUN_STAIR"),
 IfcRamp:common("Ramps","STRAIGHT_RUN_RAMP"),
 IfcBuildingElementPart:common("Parts / Generic Models","")
};
const keyClass=new Map(Object.keys(CLASSES).map(k=>[k.toLowerCase(),k]));
export const FIELDS=[
 ["IfcExportAs","IFC class; optionally IfcWall.SOLIDWALL. Alias: ifcClass","IfcWall"],
 ["IfcExportType","PredefinedType enumeration. Alias: IfcPredefinedType","SOLIDWALL"],
 ["IfcName","Occurrence name (defaults to Rhino object name)","Wall-001"],
 ["IfcTypeName","Shared IFC type name; same class and name share one type","Basic Wall 250mm"],
 ["IfcFamilyName","Optional family hint, stored as metadata; does NOT load/create RFA","Basic Wall"],
 ["IfcDescription","Occurrence description","External wall"],
 ["IfcObjectType","Occurrence custom object type; required for USERDEFINED","Custom Wall"],
 ["IfcTag","Occurrence tag / mark","W-001"],
 ["IfcMaterial","IFC material name; alias: material","Concrete"],
 ["IfcStorey","Spatial containment / building storey","Level 01"],
 ["IfcStoreyElevation","Storey elevation in metres (world geometry stays fixed)","0"],
 ["IfcGeometry","Auto, Brep or SweptSolid (native mode; swept currently wall box only)","Auto"],
 ["Pset_WallCommon.IsExternal","Typed IFC boolean","true"],
 ["Pset_WallCommon.LoadBearing","Typed IFC boolean","false"],
 ["Pset_WallCommon.FireRating","Typed IFC label","REI 60"],
 ["Type.Pset_WallCommon.IsExternal","Shared type-level property","true"],
 ["MySet.PanelId","Custom IFC property set (renamed Rhino_MySet)","P-001"]
];
const bools=["IsExternal","LoadBearing","ExtendToStructure","Compartmentation","HandicapAccessible","FireExit","SelfClosing","SmokeStop","Combustible"];
// Curated official properties, not a universal IFC property schema. Unknown reserved Pset_ fields are rejected.
const commonFields={IsExternal:"IFCBOOLEAN",LoadBearing:"IFCBOOLEAN",FireRating:"IFCLABEL",ThermalTransmittance:"IFCTHERMALTRANSMITTANCEMEASURE",AcousticRating:"IFCLABEL"};
export const PSETS={
 Pset_WallCommon:{...commonFields,ExtendToStructure:"IFCBOOLEAN",Compartmentation:"IFCBOOLEAN"},
 Pset_SlabCommon:{...commonFields,Compartmentation:"IFCBOOLEAN"},
 Pset_BeamCommon:{IsExternal:"IFCBOOLEAN",LoadBearing:"IFCBOOLEAN",FireRating:"IFCLABEL"},
 Pset_ColumnCommon:{IsExternal:"IFCBOOLEAN",LoadBearing:"IFCBOOLEAN",FireRating:"IFCLABEL"},
 Pset_DoorCommon:{IsExternal:"IFCBOOLEAN",FireRating:"IFCLABEL",ThermalTransmittance:"IFCTHERMALTRANSMITTANCEMEASURE",AcousticRating:"IFCLABEL",FireExit:"IFCBOOLEAN",SelfClosing:"IFCBOOLEAN",SmokeStop:"IFCBOOLEAN",HandicapAccessible:"IFCBOOLEAN"},
 Pset_WindowCommon:{IsExternal:"IFCBOOLEAN",FireRating:"IFCLABEL",ThermalTransmittance:"IFCTHERMALTRANSMITTANCEMEASURE",AcousticRating:"IFCLABEL"}
};
function str(v){return String(v??"").trim();}
export function readMapping(record){const raw=record.userText||{},m=new Map(Object.entries(raw).map(([k,v])=>[k.toLowerCase(),str(v)])),get=(...keys)=>keys.map(k=>m.get(k.toLowerCase())).find(Boolean)||"";
 const requested=get("IfcExportAs","ifcClass")||"IfcBuildingElementProxy",parts=requested.split(".");
 if(parts.length>2)throw Error("Invalid IfcExportAs: "+requested);
 const kind=keyClass.get(parts[0].toLowerCase());if(!kind)throw Error("Unsupported IFC class "+parts[0]+"; see BIM mapping guide");
 const explicit=get("IfcExportType","IfcPredefinedType"),pre=(explicit||parts[1]||"NOTDEFINED").toUpperCase();
 if(explicit&&parts[1]&&pre!==parts[1].toUpperCase())throw Error("Conflicting predefined types");
 if(!["NOTDEFINED","USERDEFINED",...CLASSES[kind].values].includes(pre))throw Error("Unsupported "+kind+" predefined type "+pre);
 const typeName=get("IfcTypeName"),objectType=get("IfcObjectType"),family=get("IfcFamilyName"),geometry=get("IfcGeometry").toLowerCase()||"auto";
 if(pre==="USERDEFINED"&&!objectType)throw Error("USERDEFINED requires IfcObjectType");
 if(!["auto","brep","sweptsolid"].includes(geometry))throw Error("IfcGeometry must be Auto, Brep or SweptSolid");
 const elevation=get("IfcStoreyElevation"),e=elevation===""?0:Number(elevation);
 if(!Number.isFinite(e))throw Error("IfcStoreyElevation must be a number in metres");
 const props={},typeProps={};for(const [key,v] of Object.entries(raw)){const p=key.split("."),isType=p[0]==="Type";if(isType)p.shift();if(p.length!==2||p[0]==="IfcExportAs")continue;const [set,property]=p;if(!set||!property||/^Ifc/i.test(set))continue;let name=set,measure="IFCTEXT";if(set.startsWith("Pset_")){const schema=PSETS[set];if(!schema?.[property])throw Error("Unsupported standard property "+key+"; see BIM mapping guide");if(set!=="Pset_"+kind.slice(3)+"Common")throw Error(set+" does not match "+kind);measure=schema[property];}else name="Rhino_"+set.replace(/^Rhino_/,"");const value=str(v);let typed=value;if(measure==="IFCBOOLEAN"){if(!/^(true|false|1|0|yes|no)$/i.test(value))throw Error(key+" requires a boolean");typed=/^(true|1|yes)$/i.test(value);}else if(measure==="IFCTHERMALTRANSMITTANCEMEASURE"){typed=Number(value);if(!value||!Number.isFinite(typed)||typed<0)throw Error(key+" requires a nonnegative number (W/m²K)");}const dest=isType?typeProps:props;(dest[name]??={})[property]={measure,value:typed};}
 if(Object.keys(typeProps).length&&!typeName)throw Error("Type properties require IfcTypeName");
 return {kind,pre,typeName,objectType,family,geometry,name:get("IfcName")||record.name||record.id,description:get("IfcDescription"),tag:get("IfcTag"),material:get("IfcMaterial","material"),storey:get("IfcStorey")||"Model",elevation:e,props,typeProps};
}
export function preset(kind){const c=CLASSES[kind];if(!c)throw Error("Unknown class");const data={IfcExportAs:kind,IfcExportType:c.values.filter(Boolean)[0]||"NOTDEFINED",IfcName:kind.slice(3)+"-001",IfcTypeName:kind.slice(3)+" Type A",IfcMaterial:"Concrete",IfcStorey:"Level 01",IfcStoreyElevation:"0"};if(kind==="IfcWall"){data.IfcGeometry="Auto";data["Pset_WallCommon.IsExternal"]="true";data["Pset_WallCommon.LoadBearing"]="false";}return data;}
export function stableJSON(x){if(x&&typeof x==="object"&&!Array.isArray(x))return "{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+stableJSON(x[k])).join(",")+"}";return JSON.stringify(x);}

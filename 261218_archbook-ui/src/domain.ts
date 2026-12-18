export type Panel = {id:string; moduleId:string; name:string; row:number; column:number; material:string; tags:string[]; visible:boolean; width:number; height:number; position:[number,number,number]; rotation:number};
export type Module = {id:string;name:string;parameters:{radius:number;levels:number;columns:number}};
export type Model = {id:string;name:string;modules:Module[]};
export type View = {id:string;name:string;modelId:string};
export type Project = {name:string;models:Model[];objects:Panel[];views:View[]};
export const moduleId="facade";
export function createProject(columns=24,levels=6):Project{
  const radius=14,objects:Panel[]=[];
  for(let row=0;row<levels;row++)for(let column=0;column<columns;column++){
    const a=-1.1+(column+.5)*2.2/columns;
    const id="P-"+String(row+1).padStart(2,"0")+"-"+String(column+1).padStart(2,"0");
    objects.push({id,moduleId,name:"Panel "+id.slice(2),row:row+1,column:column+1,material:column%5===0?"Aluminium":"Glass",tags:[row===0?"Ground":"Typical",column%5===0?"Opaque":"Transparent"],visible:true,width:radius*2.2/columns*.93,height:1.8,position:[radius*Math.sin(a),(row+.5)*2,radius*(Math.cos(a)-.8)],rotation:a});
  }
  return {name:"Arc Pavilion",models:[{id:"envelope",name:"Envelope",modules:[{id:moduleId,name:"Curved facade",parameters:{radius,levels,columns}}]}],objects,views:[{id:"perspective",name:"Perspective",modelId:"envelope"},{id:"elevation",name:"Elevation",modelId:"envelope"}]};
}
export function selectIds(current:string[],id:string|null,additive=false):string[]{if(!id)return additive?current:[];return additive?(current.includes(id)?current.filter(x=>x!==id):[...current,id]):[id]}
export function editObjects(project:Project,ids:string[],patch:Partial<Pick<Panel,"name"|"material"|"tags"|"visible">>):Project{const keys=new Set(ids);return {...project,objects:project.objects.map(p=>keys.has(p.id)?{...p,...patch}:p)}}
export function editParameter(project:Project,id:string,key:keyof Module["parameters"],value:number):Project{if(!Number.isFinite(value)||value<=0)return project;return {...project,models:project.models.map(m=>({...m,modules:m.modules.map(x=>x.id===id?{...x,parameters:{...x.parameters,[key]:value}}:x)}))}}

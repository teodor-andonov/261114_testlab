
export function createCommands(){
  const map=new Map();
  return {
    add(command){if(map.has(command.id))throw Error('Duplicate command '+command.id);map.set(command.id,command)},
    list(group){return [...map.values()].filter(c=>!group||c.group===group)},
    run(id){return map.get(id)?.run()},
    keys(){return Object.fromEntries([...map.values()].filter(c=>c.key).map(c=>[c.key,()=>{c.run();return true}]))}
  };
}

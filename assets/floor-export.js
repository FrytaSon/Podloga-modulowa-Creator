import * as THREE from './vendor/three.module.js';
import {GLTFExporter} from './vendor/GLTFExporter.js';
import {makeFloor,disposeFloor,tileSpecs} from './viewer-core.js?v=2';

export function buildExportFloor(project){
  const {layout,tiles}=tileSpecs(project);
  if(!tiles.length)throw Error('Dodaj co najmniej jedną płytkę do projektu.');
  const source=makeFloor(project),floor=new THREE.Group();
  floor.name='Auto-Gamma - '+project.name;
  floor.userData={units:'meters',width:layout.width,length:layout.length,tileSize:.4,visualThickness:.025,tileCount:tiles.length,fit:project.fit};
  const byColor=new Map(source.children.map(mesh=>[mesh.name.slice(6),mesh]));
  for(const tile of tiles){
    const original=byColor.get(tile.color);
    const mesh=new THREE.Mesh(original.geometry,original.material);
    const col=tile.index%project.cols,row=Math.floor(tile.index/project.cols);
    mesh.name='Plytka_'+(row+1)+'_'+(col+1)+'_'+tile.color;
    mesh.position.set(tile.x,-.0125,tile.z);
    mesh.scale.set(tile.width,1,tile.length);
    mesh.userData={row:row+1,column:col+1,color:tile.color,width:tile.width,length:tile.length};
    floor.add(mesh);
  }
  floor.updateMatrixWorld(true);
  return {floor,dispose:()=>disposeFloor(source)};
}

export async function exportFloorGLB(project){
  const {floor,dispose}=buildExportFloor(project);
  const converted=new Map();
  try{
    floor.traverse(mesh=>{
      const material=mesh.material,original=material?.normalMap;
      if(!original?.isDataTexture)return;
      if(!converted.has(original)){
        const image=original.image,canvas=document.createElement('canvas');
        canvas.width=image.width;canvas.height=image.height;
        canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(image.data),image.width,image.height),0,0);
        const texture=new THREE.CanvasTexture(canvas);
        texture.colorSpace=original.colorSpace;
        texture.flipY=original.flipY;
        converted.set(original,texture);
      }
      material.normalMap=converted.get(original);
    });
    return await new GLTFExporter().parseAsync(floor,{binary:true,trs:true,onlyVisible:true,maxTextureSize:64});
  }finally{
    converted.forEach(texture=>texture.dispose());
    dispose();
  }
}

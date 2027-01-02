// Keep one cover per account outside the synced workspace and backup.
// Re-encoding discards the original file name, GPS and other camera metadata.
export async function preparePhoto(file){
  if(!['image/jpeg','image/png','image/webp','image/avif'].includes(file.type))
    throw Error('Choose a JPG, PNG, WebP or AVIF photo.')
  if(file.size>20*1024*1024)throw Error('Choose a photo smaller than 20 MB.')
  const source=await createImageBitmap(file).catch(()=>null)
  if(!source)throw Error('This photo could not be opened. Try another file.')
  try{
    const ratio=Math.min(1,2048/Math.max(source.width,source.height))
    const canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.round(source.width*ratio))
    canvas.height=Math.max(1,Math.round(source.height*ratio))
    canvas.getContext('2d').drawImage(source,0,0,canvas.width,canvas.height)
    return canvas.toDataURL('image/jpeg',.92)
  }finally{source.close()}
}

// Omitted value reads, null removes, a JPEG replaces the existing photo.
export function localPhoto(key,value){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('kramos-report-photos',1)
    request.onupgradeneeded=()=>request.result.createObjectStore('photos')
    request.onerror=()=>reject(request.error)
    request.onsuccess=()=>{
      const db=request.result
      const tx=db.transaction('photos',value===undefined?'readonly':'readwrite')
      const store=tx.objectStore('photos')
      const action=value===undefined?store.get(key):value===null?store.delete(key):store.put(value,key)
      tx.oncomplete=()=>resolve(action.result)
      tx.onabort=()=>reject(tx.error)
      db.close()
    }
  })
}

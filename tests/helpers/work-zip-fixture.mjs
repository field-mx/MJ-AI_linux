import {crc32,deflateRawSync} from 'node:zlib';

export function makeWorkZip(entries){
 const local=[],central=[];
 let offset=0;
 for(const item of entries){
  const name=Buffer.from(item.name),localName=Buffer.from(item.localName??item.name);
  const uncompressed=Buffer.from(item.data||'');
  const method=item.deflate?8:0;
  const compressed=item.deflate?deflateRawSync(uncompressed):uncompressed;
  const size=item.declaredSize??uncompressed.length;
  const checksum=item.crc??crc32(uncompressed);
  const flags=0x800|(item.descriptor?8:0);
  const header=Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50);
  header.writeUInt16LE(20,4);
  header.writeUInt16LE(flags,6);
  header.writeUInt16LE(method,8);
  if(!item.descriptor){
   header.writeUInt32LE(checksum,14);
   header.writeUInt32LE(compressed.length,18);
   header.writeUInt32LE(size,22);
  }
  header.writeUInt16LE(localName.length,26);
  const descriptor=Buffer.alloc(item.descriptor?16:0);
  if(item.descriptor){
   descriptor.writeUInt32LE(0x08074b50);
   descriptor.writeUInt32LE(checksum,4);
   descriptor.writeUInt32LE(compressed.length,8);
   descriptor.writeUInt32LE(size,12);
  }
  local.push(header,localName,compressed,descriptor);
  const directory=Buffer.alloc(46);
  directory.writeUInt32LE(0x02014b50);
  directory.writeUInt16LE(0x0314,4);
  directory.writeUInt16LE(20,6);
  directory.writeUInt16LE(flags,8);
  directory.writeUInt16LE(method,10);
  directory.writeUInt32LE(checksum,16);
  directory.writeUInt32LE(compressed.length,20);
  directory.writeUInt32LE(size,24);
  directory.writeUInt16LE(name.length,28);
  directory.writeUInt32LE(((item.mode??(item.name.endsWith('/')?0o40755:0o100644))<<16)>>>0,38);
  directory.writeUInt32LE(offset,42);
  central.push(directory,name);
  offset+=header.length+localName.length+compressed.length+descriptor.length;
 }
 const index=Buffer.concat(central),end=Buffer.alloc(22);
 end.writeUInt32LE(0x06054b50);
 end.writeUInt16LE(entries.length,8);
 end.writeUInt16LE(entries.length,10);
 end.writeUInt32LE(index.length,12);
 end.writeUInt32LE(offset,16);
 return Buffer.concat([...local,index,end]);
}

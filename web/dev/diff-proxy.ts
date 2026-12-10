import type { AddressInfo } from "node:net";
import type { Plugin } from "vite";
import { managementConfig, readonlyProxyMiddleware } from "./management-proxy.ts";
import { MAX_DIFF_BYTES } from "../src/comparison/route.ts";
const prefix="/v1/workbench/diff",uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export function allowedDiffPath(raw:string){
  if(raw.length>1024||/[#\\\s]/.test(raw))return false;
  const [path,query="",extra]=raw.split("?");
  if(extra!==undefined||!path?.startsWith(`${prefix}/`)||!uuid.test(path.slice(prefix.length+1)))return false;
  const pairs=[...new URLSearchParams(query)],allowed=["old_document_id","old_checksum","new_checksum","library_id","limit","offset"];
  return pairs.length===6&&new Set(pairs.map(([k])=>k)).size===6&&pairs.every(([k,v])=>{
    if(!allowed.includes(k))return false;
    if(k==="old_document_id")return uuid.test(v);
    if(["limit","offset"].includes(k))return /^(0|[1-9][0-9]{0,5})$/.test(v)&&(k==="limit"?Number(v)>=1&&Number(v)<=100:Number(v)<=100000);
    return /^[a-f0-9]{64}$/.test(v);
  });
}
export function diffProxy():Plugin{
  return {name:"workbench-version-diff",apply:"serve",configureServer(server){
    if(server.config.mode==="replay")return;
    server.middlewares.use(readonlyProxyMiddleware(managementConfig(process.env),()=>{const a=server.httpServer?.address();return a&&typeof a!=="string"?(a as AddressInfo).port:0;},prefix,allowedDiffPath,MAX_DIFF_BYTES));
  }};
}

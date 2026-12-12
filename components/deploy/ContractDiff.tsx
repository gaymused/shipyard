'use client'
import { useMemo,useState } from 'react'
import { diffLines } from '@/lib/diff'
import { Button } from '@/components/ui/Foundation'
export default function ContractDiff({oldSource,newSource,contractName}:{oldSource:string;newSource:string;contractName:string}){
  const [expanded,setExpanded]=useState(false)
  const lines=useMemo(()=>diffLines(oldSource,newSource),[oldSource,newSource])
  const added=lines.filter(line=>line.type==='added').length,removed=lines.filter(line=>line.type==='removed').length
  const bounded=(oldSource.split('\n').length+1)*(newSource.split('\n').length+1)>1000000
  return <section className="sy-panel sy-stack"><div className="sy-section-heading"><div><p className="sy-eyebrow">SOURCE / CHANGES</p><h2>{contractName}: compare your browser reference.</h2></div><Button variant="quiet" onClick={()=>setExpanded(value=>!value)} aria-expanded={expanded} aria-controls="source-difference">{expanded?'Hide differences':'Inspect differences'}</Button></div><p className="sy-caption">{added} added lines; {removed} removed lines. The earlier source comes from this browser’s cache and is not independent proof of deployment or ownership.{bounded?' Large comparisons show changed regions as replacements; this is not a minimal diff.':''}</p>{expanded&&<div id="source-difference"><div className="sy-table-scroll" tabIndex={0} role="region" aria-label="Source line differences"><table className="sy-table sy-diff-table"><caption>First {Math.min(500,lines.length)} of {lines.length} comparison lines</caption><thead><tr><th scope="col">Earlier</th><th scope="col">Current</th><th scope="col">Change</th><th scope="col">Source</th></tr></thead><tbody>{lines.slice(0,500).map((line,index)=><tr key={index} data-change={line.type}><td>{'lineA'in line?line.lineA:''}</td><td>{'lineB'in line?line.lineB:''}</td><td>{line.type==='added'?'+':line.type==='removed'?'−':'='}</td><td><code>{line.text}</code></td></tr>)}</tbody></table></div>{lines.length>500&&<p className="sy-caption">The display stops at 500 lines to keep the view responsive. Your complete current source remains available in the source workspace.</p>}</div>}</section>
}

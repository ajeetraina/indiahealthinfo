import Link from "next/link";import {notFound} from "next/navigation";import type {Metadata} from "next";import {guides,authors} from "@/lib/content";import {guideImage,sectionImage,hasPhoto} from "@/lib/daily-guides";import {resolveReview,type GuideReview} from "@/lib/review";
export function generateStaticParams(){return guides.map(g=>({slug:g.slug}))}
export async function generateMetadata({params}:{params:Promise<{slug:string}>}):Promise<Metadata>{const {slug}=await params;const guide=guides.find(g=>g.slug===slug);return guide?{title:guide.title,description:guide.summary,openGraph:{images:[hasPhoto(guide)?{url:guideImage(guide).src,width:1536,height:1024,alt:guideImage(guide).alt}:{url:`/blog/${guide.slug}.svg`,width:1200,height:630,alt:guide.title}]},alternates:{canonical:`/guides/${guide.slug}/`}}:{}}
const SITE="https://indiahealthinfo.com";
export default async function Page({params}:{params:Promise<{slug:string}>}){
  const {slug}=await params;const g=guides.find(g=>g.slug===slug);if(!g)notFound();
  const author=("author" in g)?authors[g.author as keyof typeof authors]:null;
  const lead=("lead" in g?g.lead:[]) as readonly string[];
  const references=("references" in g?g.references:[]) as readonly (readonly [string,string])[];
  const furtherReading=("furtherReading" in g?g.furtherReading:[]) as readonly (readonly [string,string])[];
  const faqs=("faqs" in g?g.faqs:[]) as readonly (readonly [string,string])[];
  const related=(("related" in g?g.related:[]) as readonly string[]).map(s=>guides.find(x=>x.slug===s)).filter((x):x is NonNullable<typeof x>=>!!x);
  const review=resolveReview(g as {slug:string;review?:GuideReview});
  const aiAssisted="aiAssisted" in g&&!!g.aiAssisted;
  const updated=("updated" in g?g.updated:undefined) as string|undefined;
  const hero=guideImage(g);
  const ld={"@context":"https://schema.org","@graph":[{"@type":"Article","headline":g.title,"description":g.summary,"image":`${SITE}${hero.src}`,"datePublished":g.date,"dateModified":updated??g.date,"inLanguage":"en","articleSection":g.category,"author":author?{"@type":"Person","name":author.name,"url":author.linkedin,"jobTitle":author.role}:{"@type":"Organization","name":"IndiaHealthInfo","url":SITE},"publisher":{"@type":"Organization","name":"IndiaHealthInfo","logo":{"@type":"ImageObject","url":`${SITE}/logo.svg`}},"mainEntityOfPage":{"@type":"WebPage","@id":`${SITE}/guides/${g.slug}/`,...(review.reviewed?{"reviewedBy":{"@type":"Person","name":review.reviewer.name,"url":review.reviewer.url,"honorificSuffix":review.reviewer.credentials},"lastReviewed":review.date}:{})}},{"@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"Home","item":`${SITE}/`},{"@type":"ListItem","position":2,"name":"Guides","item":`${SITE}/guides/`},{"@type":"ListItem","position":3,"name":g.title,"item":`${SITE}/guides/${g.slug}/`}]},...(faqs.length?[{"@type":"FAQPage","mainEntity":faqs.map(([q,a])=>({"@type":"Question","name":q,"acceptedAnswer":{"@type":"Answer","text":a}}))}]:[])]};
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(ld)}}/>
    <div className="page-head"><div className="wrap"><div className="eyebrow">{g.category} · Independent guide</div><h1>{g.title}</h1><p>{g.summary}</p><div className="meta">{author&&<>By <a href={author.linkedin} target="_blank" rel="noopener noreferrer">{author.name}</a> · </>}Published {g.date}{updated&&<> · Updated {updated}</>} · {review.reviewed?<>Medically reviewed by <a href={review.reviewer.url} target="_blank" rel="noopener noreferrer">{review.reviewer.name}</a>, {review.reviewer.credentials}, on {review.date}</>:<>Not yet medically reviewed</>}</div></div></div>
    <section className="section"><article className="wrap article">
      <img src={hero.src} alt={hero.alt} fetchPriority="high" style={{display:"block",width:"100%",height:"auto",aspectRatio:hasPhoto(g)?"3 / 2":undefined,objectFit:"cover",borderRadius:16,marginBottom:28}}/>
      <div className="notice">Educational information only; not a substitute for medical, insurance, immigration or legal advice. Always confirm details with the relevant professional or authority.{aiAssisted&&<> This guide was drafted with AI assistance from a restricted list of official sources{review.reviewed?" and medically reviewed as shown above":" and has not yet been medically reviewed"}.</>} See our <Link href="/editorial-policy/">editorial policy</Link>.</div>
      {lead.map((p,i)=><p key={i} style={{fontSize:"1.08rem"}}>{p}</p>)}
      {g.sections.map((s,si)=>{const simg=sectionImage(g,si);return <section key={s.heading}>
        <h2>{s.heading}</h2>
        {"body" in s && (Array.isArray(s.body)?(s.body as readonly string[]).map((p,i)=><p key={i}>{p}</p>):<p>{s.body as string}</p>)}
        {"points" in s && <ul>{(s.points as readonly (readonly [string,string])[]).map(([b,t],i)=><li key={i}><strong>{b}</strong> {t}</li>)}</ul>}
        {"list" in s && ("ordered" in s&&s.ordered?<ol>{(s.list as readonly string[]).map((x,i)=><li key={i}>{x}</li>)}</ol>:<ul>{(s.list as readonly string[]).map((x,i)=><li key={i}>{x}</li>)}</ul>)}
        {"table" in s && <table style={{width:"100%",borderCollapse:"collapse",margin:"8px 0 4px"}}><thead><tr>{(s.table.head as readonly string[]).map(h=><th key={h} style={{textAlign:"left",border:"1px solid #cfdae6",padding:"8px 12px",background:"#eef4fa"}}>{h}</th>)}</tr></thead><tbody>{(s.table.rows as readonly (readonly string[])[]).map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j} style={{border:"1px solid #cfdae6",padding:"8px 12px",verticalAlign:"top"}}>{c}</td>)}</tr>)}</tbody></table>}
        {"after" in s && <p>{s.after as string}</p>}
        {simg && <figure style={{margin:"20px 0 8px"}}><img src={simg.src} alt={simg.alt} loading="lazy" style={{display:"block",width:"100%",height:"auto",aspectRatio:"3 / 2",objectFit:"cover",borderRadius:14}}/></figure>}
      </section>})}
      {faqs.length>0&&<section><h2>Frequently asked questions</h2>{faqs.map(([q,a])=><div key={q}><h3>{q}</h3><p>{a}</p></div>)}</section>}
      {furtherReading.length>0&&<section><h2>Further reading</h2><ul>{furtherReading.map(([t,u])=><li key={u}><a href={u} target="_blank" rel="noopener">{t}</a></li>)}</ul></section>}
      {references.length>0&&<section><h2>References</h2><ol>{references.map(([t,u],i)=><li key={i} style={{marginBottom:8}}>{t} <a href={u} target="_blank" rel="noopener noreferrer" style={{wordBreak:"break-all"}}>{u}</a></li>)}</ol></section>}
      {g.sources.length>0&&<section><h2>Official resources</h2><ul>{g.sources.map(([name,url])=><li key={url}><a href={url} target="_blank" rel="noopener noreferrer">{name}</a></li>)}</ul></section>}
      {author&&<section className="notice" style={{marginTop:28}}><h2 style={{marginTop:0}}>About the author</h2><p style={{marginBottom:6}}><strong>{author.name}</strong> — {author.role}</p><p>{author.bio}</p><p style={{marginBottom:0}}><a href={author.linkedin} target="_blank" rel="noopener noreferrer">{author.name} on LinkedIn →</a></p></section>}
      {related.length>0&&<section><h2>Related guides</h2><ul>{related.map(r=><li key={r.slug}><Link href={`/guides/${r.slug}/`}>{r.title}</Link></li>)}</ul></section>}
      <p><Link href="/guides/">← All guides</Link></p>
    </article></section>
  </>;
}

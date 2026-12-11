import sharp from "sharp";
for (const [mode,width,height] of [["desktop",1440,980],["mobile",390,844]]) {
  const sections=await Promise.all(["reference","nightmare"].map(site=>sharp("qa/"+site+"-"+mode+".jpg")
    .extract({top:0,left:0,width,height}).resize({height:mode==="desktop"?580:650}).toBuffer({resolveWithObject:true})));
  const first=sections[0].info;
  await sharp({create:{width:first.width+sections[1].info.width+12,height:first.height,channels:3,background:"#303048"}})
    .composite(sections.map(({data},index)=>({input:data,left:index?first.width+12:0,top:0})))
    .jpeg({quality:84}).toFile("qa/compare-"+mode+".jpg");
}

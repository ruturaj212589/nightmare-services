export function parseCsv(source:string) {
  const rows:string[][]=[];
  let row:string[]=[];
  let value="";
  let quoted=false;
  const input=source.replace(/^\uFEFF/,"").replaceAll("\r\n","\n").trimEnd()+"\n";
  for(let index=0;index<input.length;index++){
    const char=input[index];
    if(char==='"'){
      if(quoted && input[index+1]==='"'){value+='"';index++;}
      else if(quoted || !value.length) quoted=!quoted;
      else throw new Error("Unexpected quote in CSV.");
    } else if(!quoted && (char==="," || char==="\n")){
      row.push(value);value="";
      if(char==="\n"){rows.push(row);row=[];}
    } else value+=char;
  }
  if(quoted || rows.length<2) throw new Error("CSV requires a header and at least one complete row.");
  const header=rows.shift()!;
  if(new Set(header).size!==header.length || rows.some(line=>line.length!==header.length)) throw new Error("CSV columns do not match.");
  return rows.map(line=>Object.fromEntries(header.map((field,index)=>[field,line[index]])));
}
export function csvCell(value:unknown){
  const string=String(value ?? "");
  return '"'+(/^[\s]*[=+\-@\t\r]/.test(string)?"'":"")+string.replaceAll('"','""')+'"';
}

// Supabase FunctionsHttpError.message is generic; the response JSON explains the
// actual validation or Auth failure without exposing credentials to console logs.
export async function functionResult({data,error}){
 if(error){
  let message=error.message||'Account request failed';
  try{
   const context=error.context;
   if(context?.clone){
    const body=await context.clone().json();
    if(typeof body?.error==='string')message=body.error;
   }
  }catch{/* network failures need the generic fallback */}
  throw Error(message);
 }
 if(data?.error)throw Error(String(data.error));
 return data;
}

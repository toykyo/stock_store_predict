import { getVariableModels } from '../../../monitoring/data';
export async function GET(request: Request) {
  const feature=new URL(request.url).searchParams.get('feature');
  if(!feature || !/^[a-z][a-z0-9_]{0,199}$/.test(feature)) return Response.json({error:'Invalid feature'}, {status:400});
  return Response.json(await getVariableModels(feature));
}

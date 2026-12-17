// Send www.indiahealthinfo.com to indiahealthinfo.com with a permanent redirect,
// so Google sees one address per page.
export const onRequest = async ({ request, next }: { request: Request; next: () => Promise<Response> }) => {
  const url = new URL(request.url);
  if (url.hostname === "www.indiahealthinfo.com") {
    url.hostname = "indiahealthinfo.com";
    return Response.redirect(url.toString(), 301);
  }
  return next();
};

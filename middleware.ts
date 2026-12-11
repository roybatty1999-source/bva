export const config = {
  // Intercetta tutte le rotte del sito
  matcher: '/(.*)',
};

export default function middleware(request: Request): Response {
  const basicAuth = request.headers.get('authorization');

  if (basicAuth) {
    const authValue = basicAuth.split(' ')[1];
    // Decodifica "utente:password" da Base64
    const decoded = atob(authValue);
    const separatorIndex = decoded.indexOf(':');
    const user = decoded.slice(0, separatorIndex);
    const pwd = decoded.slice(separatorIndex + 1);

    // Legge gli utenti autorizzati dalla variabile d'ambiente su Vercel
    const validUsers = (process.env.BASIC_AUTH_USERS || '')
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);

    const isAuthorized = validUsers.some((pair) => {
      const idx = pair.indexOf(':');
      if (idx === -1) return false;
      const validUser = pair.slice(0, idx);
      const validPwd = pair.slice(idx + 1);
      return user === validUser && pwd === validPwd;
    });

    if (isAuthorized) {
      // Lascia proseguire la richiesta verso i file statici di Vite/React
      return new Response(null, {
        headers: {
          'x-middleware-next': '1',
        },
      });
    }
  }

  // Credenziali mancanti o errate: mostra la finestra di login del browser
  return new Response('Accesso riservato - Autenticazione richiesta', {
    status: 401,
    headers: {
      'WWW-Authenticate': 'Basic realm="Area Riservata"',
    },
  });
}

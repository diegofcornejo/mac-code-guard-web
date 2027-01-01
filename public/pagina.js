(() => {
  // Iniciar solo al llegar al ejemplo. Después, la persona controla la pausa.
  const demos = [...document.querySelectorAll('.demo video')];
  if (demos.length && 'IntersectionObserver' in window) {
    const reducir = matchMedia('(prefers-reduced-motion: reduce)');
    for (const demo of demos) {
      const inicio = new IntersectionObserver(([entrada]) => {
        if (entrada.intersectionRatio < 0.35) return;
        inicio.disconnect();
        if (!reducir.matches && !demo.played.length) demo.play().catch(() => {});
      }, { threshold: 0.35 });
      inicio.observe(demo);
    }
    reducir.addEventListener('change', () => {
      if (reducir.matches) for (const demo of demos) demo.pause();
    });
  }

  // Copiar la orden: el requisito queda fijo y el botón confirma aparte.
  for (const orden of document.querySelectorAll('.orden')) {
    const texto = orden.querySelector('pre'), boton = orden.querySelector('button'), estado = orden.querySelector('.estado');
    const original = boton.textContent;
    let aviso;
    boton.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(texto.textContent);
        estado.textContent = boton.dataset.copiado;
        boton.textContent = 'Copiado ✓';
        clearTimeout(aviso);
        aviso = setTimeout(() => { boton.textContent = original; }, 2000);
      } catch {
        getSelection().selectAllChildren(texto);
        estado.textContent = 'No se pudo copiar solo. El texto quedó seleccionado: cópialo con ⌘C.';
      }
    });
  }

  // Un enlace a una pregunta cerrada la abre.
  const abrirAncla = () => {
    if (!location.hash) return;
    const destino = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    const pregunta = destino && destino.closest('details');
    if (pregunta) pregunta.open = true;
  };
  abrirAncla();
  addEventListener('hashchange', abrirAncla);

  // El muro solo toma el tabulador cuando de verdad se puede desplazar.
  const muro = document.querySelector('.muro');
  if (muro) {
    const ajustarMuro = () => {
      if (muro.scrollWidth > muro.clientWidth + 1) {
        muro.tabIndex = 0;
        muro.setAttribute('role', 'region');
      } else {
        muro.removeAttribute('tabindex');
        muro.removeAttribute('role');
      }
    };
    ajustarMuro();
    addEventListener('resize', ajustarMuro, { passive: true });
  }

  // Sección activa en la navegación.
  const enlaces = [...document.querySelectorAll('.cab nav a[href^="#"]')];
  const secciones = enlaces.map((a) => document.getElementById(a.hash.slice(1))).filter(Boolean);
  if ('IntersectionObserver' in window && secciones.length) {
    const observador = new IntersectionObserver((entradas) => {
      for (const entrada of entradas) {
        if (!entrada.isIntersecting) continue;
        for (const a of enlaces) {
          if (a.hash === '#' + entrada.target.id) a.setAttribute('aria-current', 'true');
          else a.removeAttribute('aria-current');
        }
      }
    }, { rootMargin: '-45% 0px -50% 0px' });
    secciones.forEach((s) => observador.observe(s));
  }
})();

(() => {
  const orden = document.getElementById('orden'), boton = document.getElementById('copiar'), estado = document.getElementById('estado');
  boton.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(orden.textContent); estado.textContent = 'Copiado. Pégalo en tu agente.'; }
    catch { getSelection().selectAllChildren(orden); estado.textContent = 'No se pudo copiar solo. El texto quedó seleccionado: cópialo con ⌘C.'; }
  });
})();

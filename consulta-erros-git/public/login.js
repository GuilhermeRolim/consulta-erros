const f = document.getElementById("f"), erro = document.getElementById("erro"), b = document.getElementById("b");
f.addEventListener("submit", async e => {
  e.preventDefault();
  erro.textContent = ""; b.disabled = true;
  try {
    const r = await fetch("/api/login", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuario: document.getElementById("u").value.trim(), senha: document.getElementById("s").value }),
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok) return location.replace("/");
    erro.textContent = j.erro || "Não foi possível entrar.";
  } catch (x) { erro.textContent = "Sem conexão com o servidor."; }
  b.disabled = false;
});

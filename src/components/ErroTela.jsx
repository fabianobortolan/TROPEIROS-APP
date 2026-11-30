import React from "react";

// Rede de proteção: se uma parte do app der erro, mostra a mensagem com botões
// (Voltar / Recarregar) em vez de deixar a tela inteira em branco.
export default class ErroTela extends React.Component {
  constructor(props) {
    super(props);
    this.state = { erro: null };
  }

  static getDerivedStateFromError(erro) {
    return { erro };
  }

  componentDidCatch(erro, info) {
    console.error(`[${this.props.nome || "app"}]`, erro, info?.componentStack);
  }

  render() {
    const { erro } = this.state;
    if (!erro) return this.props.children;
    const texto = `${erro?.name || "Erro"}: ${erro?.message || String(erro)}\n${(erro?.stack || "").split("\n").slice(0, 4).join("\n")}\n${navigator.userAgent}`;
    const voltar = () => { this.setState({ erro: null }); this.props.onVoltar?.(); };
    const copiar = () => { try { navigator.clipboard?.writeText(texto); } catch { /* sem permissão */ } };
    return (
      <div className="fixed inset-0 z-[95] flex items-center justify-center p-5" style={{ background: "#FBF6EA", color: "#2E2418" }}>
        <div className="w-full max-w-md space-y-4">
          <div className="text-lg font-bold">Ops, {this.props.nome ? `o ${this.props.nome}` : "o app"} encontrou um erro.</div>
          <p className="text-sm opacity-80">Tire um print desta tela e envie ao Claude para corrigir.</p>
          <pre className="text-[11px] leading-snug whitespace-pre-wrap break-words rounded-xl p-3 max-h-[40vh] overflow-auto" style={{ background: "#F3EAD6" }}>{texto}</pre>
          <div className="flex gap-2">
            {this.props.onVoltar && (
              <button type="button" onClick={voltar} className="flex-1 h-12 rounded-xl font-semibold" style={{ background: "#6B4F2E", color: "#FFFDF8" }}>Voltar</button>
            )}
            <button type="button" onClick={() => location.reload()} className="flex-1 h-12 rounded-xl font-semibold" style={{ background: "#F3EAD6" }}>Recarregar</button>
            <button type="button" onClick={copiar} className="h-12 px-3 rounded-xl text-sm" style={{ background: "#F3EAD6" }}>Copiar</button>
          </div>
        </div>
      </div>
    );
  }
}

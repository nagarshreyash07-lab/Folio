const pillars = ['Verified publishing rights', 'Protected in-platform reading', 'A personal digital library', 'Creator-first publishing'];

export default function HomePage() {
  return <main className="shell pixel-home">
    <header className="topbar">
      <a className="brand" href="/" aria-label="Folio home">FOLIO</a>
      <nav className="nav" aria-label="Main navigation"><a href="/catalogue">Discover</a><a href="#publish">Publish</a><a href="#about">About</a><a href="/wallet">Wallet</a><a href="/login">Sign in</a><a href="/register">Join FOLIO</a></nav>
    </header>
    <section className="hero" id="about">
      <div className="eyebrow">An independent knowledge ecosystem</div>
      <h1>Knowledge should circulate.</h1>
      <p>Discover ideas, publish your work and build a library that stays with you. FOLIO is being built around verified publishing rights, protected reading and a fairer relationship between creators and readers.</p>
      <div className="actions"><a className="primary" href="/catalogue">Explore publications</a><a className="secondary" href="#publish">For creators</a></div>
    </section>
    <img className="shelf" src="/pixel/bookshelf.svg" alt="" />
    <section className="section" id="discover">
      <div className="eyebrow">Built on trust</div>
      <h2 style={{fontFamily:'Georgia,serif',fontWeight:500,fontSize:34}}>More than a digital bookshelf.</h2>
      <p style={{color:'var(--muted)',lineHeight:1.7,maxWidth:650}}>Every publication must have verified distribution rights. Original manuscripts stay in private storage. Readers access authorised content through FOLIO's reading experience.</p>
      <div>{pillars.map((item) => <span className="pill" key={item}>{item}</span>)}</div>
    </section>
    <section className="section" id="coins">
      <div className="eyebrow">Folio Coins and resale</div>
      <h2>Finished a book? Pass it on.</h2>
      <div className="steps">
        <article><h3>1. List it</h3><p>Where the author allows resale, offer your copy to another reader.</p></article>
        <article><h3>2. Pass on access</h3><p>After payment is confirmed, the buyer gets access and yours ends.</p></article>
        <article><h3>3. Earn</h3><p>Sellers and authors receive their shares. Buyers may receive reward coins.</p></article>
      </div>
      <div className="actions"><a className="primary" href="/exchange">Browse resale listings</a></div>
    </section>
    <section className="section" id="publish">
      <div className="eyebrow">For authors and publishers</div>
      <h2 style={{fontFamily:'Georgia,serif',fontWeight:500,fontSize:34}}>Your work. Your rights. A wider readership.</h2>
      <p style={{color:'var(--muted)',lineHeight:1.7,maxWidth:650}}>FOLIO's publishing workflow will make rights declarations, evidence review and distribution permissions part of the publishing process—not an afterthought.</p>
    </section>
    <footer style={{padding:'25px 0 45px',color:'var(--muted)',fontSize:12}}>FOLIO · Read. Publish. Exchange. Grow. · Early development foundation</footer>
  </main>;
}

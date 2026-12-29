import './library.css';

const CARDS = ['a', 'b', 'c', 'd', 'e'];

/** 데이터를 기다리는 목록의 자리(PERF-003). 목록과 같은 배치 클래스를 써서 내용이 들어와도 밀리지 않는다. */
export function LibraryPlaceholder() {
  return <div className="library-main is-placeholder" aria-hidden="true">
    <div className="search-field"/>
    <div className="count-bar"><div className="segmented"/></div>
    <div className="note-list">{CARDS.map((card) => <div key={card} className="note-card"><i/><i/></div>)}</div>
  </div>;
}

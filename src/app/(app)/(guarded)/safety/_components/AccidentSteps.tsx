/**
 * What the law asks of the employer after an accident or acute poisoning. A reminder only: the system files nothing.
 * Sources, clause by clause: docs/improvement/MP22_SAFETY_TERMS.md. Change the text only together with that file.
 */
const STEPS: [string, string][] = [
  ["Осолдогчид анхан шатны тусламж үзүүлж, 24 цагийн дотор эмнэлэгт хүргэх.", "Хууль 29.1, дүрэм 6.3"],
  ["Хөдөлмөрийн хяналтын улсын байцаагчид «Яаралтай мэдэгдэх хуудас»-аар болон утсаар мэдэгдэх. Хүний амь нас хохирсон бол цагдаагийн байгууллагад мөн мэдэгдэнэ.", "Дүрэм 6.2"],
  ["Осол гарсан ажлын байрыг хамгаалалтад авах, боломжгүй бол гэрэл зураг, дүрс бичлэгээр баримтжуулах.", "Дүрэм 6.4, 6.5"],
  ["Орон тооны бус байнгын комисс 48 цагийн дотор судлан бүртгэж, акт үйлдэх. Хүнд гэмтэл, нас баралтын улмаас шинжилгээ шаардлагатай бол ажлын 21 хоног.", "Дүрэм 3.8, 3.16"],
  ["Судлан бүртгэж дууссанаас хойш ажлын 3 өдөрт багтаан актыг улсын байцаагчид хүргүүлэх.", "Дүрэм 3.9"],
];

export function AccidentSteps({ actDue }: { actDue: string | null }) {
  return (
    <section aria-labelledby="accident-steps-h" className="space-y-3 rounded-xl border border-border bg-warning-subtle p-5 text-warning-emphasis" data-testid="accident-steps">
      <h2 id="accident-steps-h" className="font-medium">Ажил олгогчийн хуулиар хүлээсэн үүрэг</h2>
      <ol className="list-decimal space-y-2 pl-5 text-sm">
        {STEPS.map(([text, source]) => <li key={source}>{text} <span className="whitespace-nowrap">({source})</span></li>)}
      </ol>
      <p className="text-sm">{actDue ? <>Акт үйлдэх 48 цаг дуусах: <strong>{actDue}</strong></> : "Болсон цаг бүртгээгүй тул 48 цагийн хугацааг тооцоогүй."}</p>
      <p className="text-xs">Хууль: Хөдөлмөрийн аюулгүй байдал, эрүүл ахуйн тухай хууль. Дүрэм: Засгийн газрын 2015 оны 269 дүгээр тогтоол. Систем акт, мэдэгдлийг илгээхгүй. Үйлдвэрлэлийн осол мөн эсэхийг комисс тогтооно. Осол, хурц хордлогыг нуун дарагдуулахыг хуулиар хориглоно (29.8).</p>
    </section>
  );
}

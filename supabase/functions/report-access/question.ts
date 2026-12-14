// Only coarse signals go to the provider. No addresses, amounts or customer text.
export async function fieldQuestion(key: string, facts: {
  sector: string; decision: string; population: string; competition: string;
}, request = fetch): Promise<string | undefined> {
  const res = await request('https://api.openai.com/v1/responses', {
    method: 'POST', signal: AbortSignal.timeout(5500),
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'gpt-6-luna', store: false, reasoning: { effort: 'none' }, max_output_tokens: 180,
      instructions: '점포 계약 전 현장 실사를 돕는다. 주어진 업종과 위험에 맞춰 이전 점주에게 어떤 증빙을 요청할지 한국어 존댓말 질문 한 문장만 출력한다. 현장에서 바로 읽을 수 있게 55자 이내로, 요일별 결제 건수처럼 한 가지 영업 자료만 묻는다. 대출, 상환, 개인 생활비, 자산에 관한 질문은 금지한다. 수치, 매출 전망, 지명, 판단 단정, 링크, 인사말은 쓰지 않는다. 업종이 불명확하면 일반 점포 질문을 한다.',
      input: JSON.stringify(facts)
    })
  });
  if (!res.ok) return;
  const result = await res.json();
  if (result.status !== 'completed' || !Array.isArray(result.output)) return;
  const message = result.output.find((item: {type: string}) => item.type === 'message');
  const part = message?.content?.[0];
  if (part?.type !== 'output_text' || typeof part.text !== 'string') return;
  const question = part.text.trim();
  if (/대출|상환|원리금|차입|생활비|융자|부채|채무|이자율|금융|차용|자산/.test(question)) return;
  if (/^[가-힣 ,·()‘’“”]{12,64}\?$/u.test(question)) return question;
}

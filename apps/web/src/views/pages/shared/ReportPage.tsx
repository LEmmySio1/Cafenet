import { useEffect, useState, type FormEvent } from 'react'
import { shopRoleLabels, type Membership } from '../../../models/auth'
import { paymentMethods } from '../../../models/orders'
import { apiRequest } from '../../../services/api'
import { getMenu } from '../../../services/menu'

const moneyColumns = new Set(['Gross sales', 'Order discounts', 'Refunds', 'Net sales', 'Average order', 'Item sales'])

type Rows = Record<string, Record<string, unknown>[]>
type Props = { initialFilters?:string; membership?: Membership; title: string; kind: 'dashboard'|'sales'|'best-sellers'|'audit' }

export default function ReportPage({membership,title,kind,initialFilters}: Props) {
  const [filters,setFilters]=useState(initialFilters??'')
  const [page,setPage]=useState(1)
  const [rows,setRows]=useState<Rows|null>(null)
  const [error,setError]=useState('')
  const [refresh,setRefresh]=useState(0)
  const [currency,setCurrency]=useState('')
  const [filterError,setFilterError]=useState('')
  const shopId=membership?.shopId
  const manager=membership?.permissions.includes('finance.view')
  useEffect(()=>{
    if(!shopId) return
    const controller=new AbortController()
    const query=new URLSearchParams(filters)
    query.set('page',String(page))
    const path='/shops/'+encodeURIComponent(shopId)+'/reports/'
    async function load() {
      setRows(null)
      setError('')
      try {
        const data=await apiRequest<Rows>(path+kind+'?'+query,{signal:controller.signal})
        if(!controller.signal.aborted) setRows(data)
      } catch(e) {
        if(!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Could not load report.')
      }
    }
    void load()
    return ()=>controller.abort()
  },[shopId,kind,filters,page,refresh])
  useEffect(()=>{
    if(!shopId || (kind!=='sales' && kind!=='best-sellers')) return
    const controller=new AbortController()
    // Report rows carry no currency; the shop menu does (every role that can view reports can open it).
    void getMenu(shopId,controller.signal).then(menu=>{ if(!controller.signal.aborted) setCurrency(menu.currency) }).catch(()=>{})
    return ()=>controller.abort()
  },[shopId,kind])
  function apply(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data=new FormData(event.currentTarget)
    if(Boolean(data.get('from'))!==Boolean(data.get('to'))) { setFilterError('Choose both a start and an end date, or leave both empty.'); return }
    setFilterError('')
    const query=new URLSearchParams()
    for(const [key,value] of data) if(typeof value==='string' && value) query.set(key,value)
    setFilters(query.toString())
    setPage(1)
    setRefresh(value=>value+1)
  }
  if (kind === 'dashboard') {
    const overview = rows?.Overview?.[0]
    const permissions = membership?.permissions
    const trend = rows?.Trend ?? []
    const today = trend.at(-1)
    const peak = Math.max(1, ...trend.map(day => Number(day.net)))
    const money = today && new Intl.NumberFormat(undefined, { style: 'currency', currency: String(today.currency) })
    return <section>
      <header className="workspace-dashboard-header" data-shop-role={membership?.role}>
        {membership && <p className="eyebrow">{shopRoleLabels[membership.role]}</p>}
        <h1>Dashboard</h1>
        <div className="record-actions">
          {permissions?.includes('pos.use') && <a className="button" href="#/app/pos">Place an order</a>}
          {permissions?.includes('inventory.view') && <a className="button button-secondary" href="#/app/inventory">Check stock</a>}
          {manager && <a className="button button-secondary" href="#/app/sales">Review sales</a>}
        </div>
      </header>
      {error ? <p role="alert">{error} <button onClick={() => setRefresh(value => value + 1)}>Retry</button></p>
        : !rows ? <p role="status">Loading shop activity…</p>
        : overview ? <dl className="record-summary">
          <div><dt><a href="#/app/orders">Open orders</a></dt><dd>{String(overview['Open orders'])}</dd></div>
          {!manager && <div><dt>My orders today</dt><dd>{String(overview['My orders'])}</dd></div>}
          {permissions?.includes('notifications.view') && <div><dt><a href="#/app/notifications">Open stock alerts</a></dt><dd>{String(overview['Open alerts'])}</dd></div>}
          {today && money && <><div><dt>Net sales today</dt><dd>{money.format(Number(today.net))}</dd></div>
            <div><dt>Paid orders served today</dt><dd>{String(today.served)}</dd></div></>}
        </dl> : <p>No shop activity available.</p>}
      {money && <section aria-labelledby="sales-trend">
        <h2 id="sales-trend">Net sales over the last 7 days</h2>
        <p>Served orders with completed payments, less recorded refunds.</p>
        {trend.every(day => Number(day.served) === 0) ? <p>No paid orders served during this period.</p> :
          <ul className="sales-trend">{trend.map(day => {
            const date = String(day.day)
            const label = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(date))
            return <li key={date}>
              <time dateTime={date}>{label}</time>
              <meter min={0} max={peak} value={Number(day.net)} aria-hidden="true" />
              <strong>{money.format(Number(day.net))}</strong>
            </li>
          })}</ul>}
      </section>}
    </section>
  }
  return <section><h1>{title}</h1>
    {kind === 'sales' && <p>Net sales reflects paid, served orders after their refunds. Cancelled-order refunds are shown separately by the date the refund was recorded.</p>}
    {kind === 'best-sellers' && <p>Rankings are by drink size. Gross item sales are measured before order-level discounts and refunds.</p>}
    <form className="record-toolbar workspace-form" onSubmit={apply}><label className="field">From<input name="from" type="date"/></label>
      <label className="field">Through<input name="to" type="date"/></label>
      {kind==='best-sellers' && <label className="field">Rank by<select name="sort"><option value="quantity">Quantity sold</option><option value="sales">Gross item sales</option></select></label>}
      {kind==='audit' && <label className="field">Action or person<input name="search" maxLength={150}/></label>}
      <button className="button">Apply filters</button></form>
    {filterError && <p role="alert" className="form-message">{filterError}</p>}
    {(kind==='sales'||kind==='best-sellers') && <p className="field-hint">Served orders only, using the shop’s local dates. Leave the dates empty for today.</p>}
    {error ? <p role="alert">{error} <button onClick={()=>setRefresh(value=>value+1)}>Retry</button></p> :
      !rows ? <p role="status">Loading…</p> : Object.entries(rows).map(([name,records])=><section key={name}><h2>{name}</h2>
        {records.length===0 ? <p>No records for this selection.</p> : <div className="record-table" role="region" aria-label={name} tabIndex={0}><table><thead><tr>
          {Object.keys(records[0]!).map(key=><th scope="col" key={key}>{moneyColumns.has(key)&&currency?`${key} (${currency})`:key}</th>)}</tr></thead>
          <tbody>{records.map((record,index)=><tr key={index}>{Object.entries(record).map(([key,value])=><td key={key}>
            {value==null?'—':typeof value==='object'?<pre>{JSON.stringify(value,null,2)}</pre>:key==='Method'&&Object.hasOwn(paymentMethods,String(value))?paymentMethods[String(value) as keyof typeof paymentMethods]:String(value)}</td>)}</tr>)}</tbody></table></div>}
      </section>)}
    {kind==='audit' && <nav aria-label="Audit pages"><button disabled={page===1} onClick={()=>setPage(page-1)}>Previous</button>
      <span> Page {page} </span><button disabled={rows?.Entries?.length!==50} onClick={()=>setPage(page+1)}>Next</button></nav>}
  </section>
}

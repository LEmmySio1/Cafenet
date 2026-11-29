import { useEffect, useState, type FormEvent } from 'react'
import type { Membership } from '../../../models/auth'
import type { StaffMember } from '../../../models/staff'
import { apiRequest } from '../../../services/api'
import { listMembers } from '../../../services/staff'

type WorkRow = { id: string; person: string; start: string; end: string|null; notes?: string|null }
type View = 'attendance'|'my-attendance'|'schedules'|'my-schedule'
function localInput(value: string|null) {
  if (!value) return ''
  const date=new Date(value)
  return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,19)
}

export default function WorkforcePage({membership,view,title}:{membership?:Membership;view:View;title:string}) {
  const shopId=membership?.shopId
  const [records,setRecords]=useState<WorkRow[]|null>(null)
  const [members,setMembers]=useState<StaffMember[]>([])
  const [editing,setEditing]=useState<WorkRow|null>(null)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [busy,setBusy]=useState(false)
  const [version,setVersion]=useState(0)
  const [range,setRange]=useState('')
  const attendance=view.endsWith('attendance')
  const path='/shops/'+encodeURIComponent(shopId??'')+'/workforce/'
  useEffect(()=>{
    if(!shopId)return
    const controller=new AbortController()
    const signal=controller.signal
    async function load() {
      setError('')
      setRecords(null)
      try {
        const [rows,staff]=await Promise.all([
          apiRequest<WorkRow[]>(path+view+range,{signal}),
          view==='schedules' ? listMembers(shopId!,signal) : Promise.resolve([]),
        ])
        if(!signal.aborted){setRecords(rows);setMembers(staff.filter(member=>member.status==='ACTIVE'))}
      } catch(e){if(!signal.aborted)setError(e instanceof Error?e.message:'Could not load records.')}
    }
    void load()
    return ()=>controller.abort()
  },[path,view,version,range,shopId])
  async function act(action:string,body:unknown,message:string) {
    if(busy)return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await apiRequest(path+action,{method:'POST',body})
      setNotice(message)
      setEditing(null)
      setVersion(v=>v+1)
      return true
    } catch(e){setError(e instanceof Error?e.message:'Could not save.');return false}
    finally{setBusy(false)}
  }
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form=event.currentTarget
    const data=new FormData(form)
    const start=new Date(String(data.get('start'))).toISOString()
    const end=data.get('end')?new Date(String(data.get('end'))).toISOString():null
    if(editing) await act('correct-attendance',{id:editing.id,start,end,reason:data.get('reason')},'Attendance corrected.')
    else if(await act('assign-shift',{membershipId:data.get('member'),start,end,notes:data.get('notes')},'Shift assigned.')) form.reset()
  }
  return <section><h1>{title}</h1>
    {attendance && <div><div className="record-actions"><button className="button" disabled={busy} onClick={()=>void act('clock-in',{},'Clocked in.')}>Clock in</button>
      <button className="button button-secondary" disabled={busy} onClick={()=>void act('clock-out',{},'Clocked out.')}>Clock out</button></div>
      <form className="record-toolbar workspace-form" onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);const q=new URLSearchParams();for(const [k,v] of data)if(v)q.set(k,String(v));setRange('?'+q)}}>
        <label className="field">From<input name="from" type="date"/></label><label className="field">Through<input name="to" type="date"/></label><button className="button">Apply filters</button>
      </form></div>}
    {(view==='schedules'||editing) && <form key={editing?.id??'shift'} className="workspace-edit" onSubmit={save}>
      <h2>{editing?'Correct attendance for '+editing.person:'Assign a shift'}</h2>
      {!editing && <label className="field">Team member<select name="member" required defaultValue=""><option disabled value="">Choose a member</option>{members.map(m=><option key={m.membershipId} value={m.membershipId}>{m.firstName} {m.lastName}</option>)}</select></label>}
      <p>Times are shown in {Intl.DateTimeFormat().resolvedOptions().timeZone}.</p>
      <label className="field">Start<input name="start" type="datetime-local" step="1" defaultValue={localInput(editing?.start??null)} required/></label>
      <label className="field">End<input name="end" type="datetime-local" step="1" defaultValue={localInput(editing?.end??null)} required={!editing}/></label>
      {editing?<label className="field">Correction reason<input name="reason" required maxLength={2000}/></label>:<label className="field">Notes<input name="notes" maxLength={2000}/></label>}
      <button className="button" disabled={busy}>{editing?'Save correction':'Assign shift'}</button>{editing && <button type="button" onClick={()=>setEditing(null)}>Cancel</button>}
    </form>}
    {error && <p role="alert">{error} <button onClick={()=>setVersion(v=>v+1)}>Reload</button></p>}
    {notice && <p role="status">{notice}</p>}
    {records===null?!error && <p>Loading…</p>:records.length===0?<p>No records for this selection.</p>:<div className="record-table" role="region" aria-label={title} tabIndex={0}><table><thead><tr><th>Team member</th><th>Start</th><th>End</th><th>{attendance?'':'Notes'}</th></tr></thead>
      <tbody>{records.map(row=><tr key={row.id}><td>{row.person}</td><td>{new Date(row.start).toLocaleString()}</td><td>{row.end?new Date(row.end).toLocaleString():'Open'}</td>
      <td>{view==='attendance'?<button onClick={()=>setEditing(row)}>Correct</button>:row.notes}</td></tr>)}</tbody></table></div>}
  </section>
}

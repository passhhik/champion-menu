export default function LeaveMenu({Dialog,close,day,saveCurrent,action}){
  return <Dialog title="Сохранить правки для всех?" close={close}>
      <p>В меню за {day} есть изменения. Если продолжить без сохранения, они пропадут. Исходное меню останется в календаре.</p>
      <div className="bottom"><button className="btn" onClick={()=>{close();action()}}>Не сохранять</button>
      <button className="btn primary" onClick={async()=>{close();if(await saveCurrent())action()}}>Сохранить для всех</button></div>
    </Dialog>
}

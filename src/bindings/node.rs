//! Node.js native addon for Urukai. Requires the native `urukai` binary.
#![cfg(feature="napi")]
use napi::{bindgen_prelude::{Buffer,Promise},Env,Error,JsObject,Result,Status,Task};
use napi_derive::napi;
use serde_json::Value;
fn local(error:crate::Error)->Error {Error::new(Status::GenericFailure,error.to_string())}
fn parse(mut arguments:serde_json::Value,run_id:Option<String>)->crate::Result<serde_json::Value> {
    let object=arguments.as_object_mut().ok_or_else(||crate::Error::validation("arguments must be an object"))?;
    if let Some(run_id)=run_id {object.insert("run_id".into(),Value::String(run_id));}
    Ok(arguments)
}
#[napi(object)]
pub struct RunStatus {pub json:String}
struct Blocking {engine:std::sync::Arc<crate::local::Engine>,action:String,arguments:serde_json::Value}
#[napi]
impl Task for Blocking {
    type Output=String;type JsValue=RunStatus;
    fn compute(&self)->Result<Self::Output> {
        let runtime=tokio::runtime::Builder::new_current_thread().enable_all().build().map_err(local)?;
        serde_json::to_string(&runtime.block_on(self.engine.call(&self.action,self.arguments.clone())).map_err(local)?).map_err(|e|Error::new(Status::GenericFailure,e.to_string()))
    }
    fn resolve(&mut self,_env:Env,output:String)->Result<Self::JsValue> {Ok(RunStatus{json:output})}
}
#[napi(ts_args_style="pythonStyle")]
impl RunStatus {}
struct Urukai {engine:std::sync::Arc<crate::local::Engine>}
#[napi]
impl Urukai {
    #[napi(constructor)]
    pub fn new(project:String,executable:Option<String>)->Result<Self> {Ok(Self{engine:std::sync::Arc::new(crate::local::Engine::open(project,executable.unwrap_or_else(||"urukai".into())).map_err(local)?)})}
    #[napi]
    pub fn start(&self,question:String,depth:Option<String>,max_calls:Option<u32>,max_requests:Option<u32>,max_tokens:Option<f64>,max_micro_usd:Option<f64>,deadline_seconds:Option<u32>,search:Option<bool>,inputs:Option<Vec<String>>,env:Env)->Result<JsObject<Promise<RunStatus>>> {
        let arguments=serde_json::json!({"question":question,"depth":depth.unwrap_or_else(||"medium".into()),"max_calls":max_calls,"max_requests":max_requests,"max_tokens":max_tokens.map(|v|v as u64),"max_micro_usd":max_micro_usd.map(|v|v as u64),"deadline_seconds":deadline_seconds,"search":search.unwrap_or(false),"inputs":inputs.unwrap_or_default()});
        self.launch(arguments,None,env)
    }
    #[napi]
    pub fn status(&self,run_id:String,env:Env)->Result<JsObject<Promise<RunStatus>>> {self.launch(serde_json::json!({}),Some(run_id),env)}
    #[napi]
    pub fn pause(&self,run_id:String,env:Env)->Result<JsObject<Promise<RunStatus>>> {self.launch(serde_json::json!({}),Some(run_id),env)}
    #[napi]
    pub fn resume(&self,run_id:String,env:Env)->Result<JsObject<Promise<RunStatus>>> {self.launch(serde_json::json!({}),Some(run_id),env)}
    #[napi]
    pub fn cancel(&self,run_id:String,env:Env)->Result<JsObject<Promise<RunStatus>>> {self.launch(serde_json::json!({}),Some(run_id),env)}
    #[napi]
    pub fn result(&self,run_id:String,env:Env)->Result<JsObject<Promise<RunStatus>>> {self.launch(serde_json::json!({}),Some(run_id),env)}
    #[napi]
    pub fn list(&self,env:Env)->Result<JsObject<Promise<RunStatus>>> {self.launch(serde_json::json!({}),None,env)}
    #[napi]
    pub fn recover(&self,env:Env)->Result<JsObject<Promise<RunStatus>>> {self.launch(serde_json::json!({}),None,env)}
}
impl Urukai {
    fn launch(&self,arguments:Value,run_id:Option<String>,env:Env)->Result<JsObject<Promise<RunStatus>>> {
        let action=if arguments.get("question").is_some(){"start".to_string()}else{"status".to_string()};
        let blocking=Blocking{engine:self.engine.clone(),action,arguments:parse(arguments,run_id).map_err(local)?};
        env.spawn(blocking).map(|task|task.promise_obj())
    }
}

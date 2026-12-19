//! Python CPython extension for Urukai. Requires the native `urukai` binary.
#![cfg(feature="python")]
use pyo3::exceptions::PyRuntimeError;
use pyo3::prelude::*;
#[pyclass(module="urukai")]
struct Engine {
    core:std::sync::Arc<crate::local::Engine>,
}
#[pymethods]
impl Engine {
    #[new]
    #[pyo3(signature=(project,executable=None))]
    fn new(project:&str,executable:Option<String>)->PyResult<Self> {
        Ok(Self{core:std::sync::Arc::new(crate::local::Engine::open(project,executable.unwrap_or_else(||"urukai".into())).map_err(python_error)?)})
    }
    /// Start autonomous research on an OS thread; waits for the run to finish.
    #[pyo3(signature=(question,depth="medium",max_calls=None,max_requests=None,max_tokens=None,max_micro_usd=None,deadline_seconds=None,search=false,inputs=vec![]))]
    fn start(&self,py:Python<'_>,question:&str,depth:&str,max_calls:Option<u32>,max_requests:Option<u32>,max_tokens:Option<u64>,max_micro_usd:Option<u64>,deadline_seconds:Option<u32>,search:bool,inputs:Vec<String>)->PyResult<PyObject> {
        if depth!="low"&&depth!="medium"&&depth!="high"&&depth!="extra-high"&&depth!="max" {return Err(python_error(crate::Error::validation("depth must be low, medium, high, extra-high or max")));}
        let json=py.allow_threads(||self.call_blocking("start",serde_json::json!({"question":question,"depth":depth,"max_calls":max_calls,"max_requests":max_requests,"max_tokens":max_tokens,"max_micro_usd":max_micro_usd,"deadline_seconds":deadline_seconds,"search":search,"inputs":inputs})))?;
        Ok(python::value(py,json))
    }
    fn status(&self,py:Python<'_>,run_id:&str)->PyResult<PyObject> {let json=py.allow_threads(||self.call_blocking("status",serde_json::json!({"run_id":run_id})))?;Ok(python::value(py,json))}
    fn pause(&self,py:Python<'_>,run_id:&str)->PyResult<PyObject> {let json=py.allow_threads(||self.call_blocking("pause",serde_json::json!({"run_id":run_id})))?;Ok(python::value(py,json))}
    fn resume(&self,py:Python<'_>,run_id:&str)->PyResult<PyObject> {let json=py.allow_threads(||self.call_blocking("resume",serde_json::json!({"run_id":run_id})))?;Ok(python::value(py,json))}
    fn cancel(&self,py:Python<'_>,run_id:&str)->PyResult<PyObject> {let json=py.allow_threads(||self.call_blocking("cancel",serde_json::json!({"run_id":run_id})))?;Ok(python::value(py,json))}
    fn result(&self,py:Python<'_>,run_id:&str)->PyResult<PyObject> {let json=py.allow_threads(||self.call_blocking("result",serde_json::json!({"run_id":run_id})))?;Ok(python::value(py,json))}
    fn list(&self,py:Python<'_>)->PyResult<PyObject> {let json=py.allow_threads(||self.call_blocking("list",serde_json::json!({})))?;Ok(python::value(py,json))}
    fn recover(&self,py:Python<'_>)->PyResult<PyObject> {let json=py.allow_threads(||self.call_blocking("recover",serde_json::json!({})))?;Ok(python::value(py,json))}
}
impl Engine {
    fn call_blocking(&self,action:&str,arguments:serde_json::Value)->PyResult<serde_json::Value> {
        let runtime=tokio::runtime::Builder::new_current_thread().enable_all().build().map_err(python_error)?;
        runtime.block_on(self.core.call(action,arguments)).map_err(python_error)
    }
}
mod python {
    use pyo3::types::PyDict;use pyo3::prelude::*;use pyo3::exceptions::PyRuntimeError;
    pub fn value(py:Python<'_>,json:serde_json::Value)->PyObject {match json {
        serde_json::Value::Null=>py.None(),serde_json::Value::Bool(b)=>b.to_object(py),
        serde_json::Value::Number(number)=>if let Some(i)=number.as_i64(){i.to_object(py)}else if let Some(u)=number.as_u64(){u.to_object(py)}else{number.as_f64().unwrap_or(f64::NAN).to_object(py)},
        serde_json::Value::String(s)=>s.to_object(py),
        serde_json::Value::Array(items)=>items.into_iter().map(|item|value(py,item)).collect::<Vec<_>>().to_object(py),
        serde_json::Value::Object(map)=>{let dict=PyDict::new(py);for (key,item) in map {let _=dict.set_item(key,value(py,item));}dict.into()}
    }}
}
fn python_error(error:crate::Error)->PyErr {PyErr::new::<PyRuntimeError,_>(error.to_string())}
#[pymodule]
fn urukai(m:&Bound<'_,PyModule>)->PyResult<()> {m.add_class::<Engine>()?;Ok(())}

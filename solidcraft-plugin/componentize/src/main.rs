fn main() {
    let a: Vec<String> = std::env::args().collect();
    let core = std::fs::read(&a[1]).unwrap();
    let out = wit_component::ComponentEncoder::default().validate(true).module(&core).unwrap().encode().unwrap();
    std::fs::write(&a[2], out).unwrap();
}

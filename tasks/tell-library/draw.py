"""python run.py jobs.json : jobs {name:[seed,prompt]}; encodes new prompts, frees the text model, then draws. Skips finished ones."""
import json,sys,os,time,gc,hashlib,torch
from diffusers import Flux2KleinPipeline as K
B="black-forest-labs/FLUX.2-klein-4B";D=torch.bfloat16;torch.set_num_threads(4)
h=lambda p:'emb/'+hashlib.md5(p.encode()).hexdigest()+'.pt'
SUF=" Realistic photograph, natural light, no text, no logos."
def jobs(): return {n:(s,p+SUF) for n,(s,p,*_) in json.load(open(sys.argv[1])).items() if not os.path.exists(f'out/{n}.png')}
while jobs():
    need=sorted({p for _,p in jobs().values() if not os.path.exists(h(p))})
    if need:
        t=time.time();e=K.from_pretrained(B,transformer=None,vae=None,torch_dtype=D)
        for p in need:
            with torch.inference_mode(): torch.save(e.encode_prompt(p,device='cpu')[0].clone(),h(p))
        del e;gc.collect();print('encoded',len(need),round(time.time()-t),flush=True)
    g=K.from_pretrained(B,text_encoder=None,tokenizer=None,torch_dtype=D);g.set_progress_bar_config(disable=True)
    while True:
        J=[(n,s,p) for n,(s,p) in jobs().items() if os.path.exists(h(p))]
        if not J: break
        n,s,p=J[0];t=time.time()
        with torch.inference_mode(): im=g(prompt_embeds=torch.load(h(p)),width=1008,height=672,num_inference_steps=4,guidance_scale=1.0,generator=torch.Generator().manual_seed(s)).images[0]
        im.save(f'out/{n}.png');print(n,round(time.time()-t),'s',len(J)-1,'left',flush=True)
    del g;gc.collect()

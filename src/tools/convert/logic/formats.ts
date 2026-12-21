import type { Category, EngineId } from "./routing";

export interface Format {
  ext: string;
  category: Category;
  engine: EngineId;
  read: boolean;
  write: boolean;
}

const make = (category: Category, engine: EngineId, read: boolean, write: boolean, exts: string) =>
  exts.split(" ").map((ext): Format => ({ ext, category, engine, read, write }));

/** Which formats each engine reads and writes. The directions follow VERT's tables. */
export const FORMATS: readonly Format[] = [
  ...make("image", "vectorizer", true, false, "png jpg jpeg jpe jfif webp gif bmp ico tif tiff pnm pbm pgm ppm pam qoi hdr exr dds ff farbfeld"),
  ...make("image", "vectorizer", false, true, "svg"),
  // Drawn as vectors by the native renderer. Only an svg can become a pdf here.
  ...make("image", "svgpdf", true, false, "svg"),
  ...make("document", "svgpdf", false, true, "pdf"),
  ...make("image", "magick", true, true, "png jpeg jpg webp gif svg svgz jxl avif ico bmp cur hdr jpe mat pbm pfm pgm pnm ppm tiff tif jfif psd aai avs bmp2 bmp3 cin dcx dds dpx dxt1 dxt5 exr farbfeld fax ff fit fits fl32 fts g3 gif87 hrz icb icon ipl j2c j2k jng jp2 jpc jpm jps miff mng mtv otb palm pam pcd pcds pcx pdb pgx phm picon pict pjpeg png00 png24 png32 png48 png64 png8 psb ptif qoi ras rgf sgi six sixel sun tga tiff64 vda vicar viff vips vst wbmp wpg xbm xpm xv"),
  ...make("image", "magick", true, false, "apng heic heif mpo ani icns nef cr2 dcm arw dng xcf rw2 raf orf pef mos raw dcr crw cr3 3fr erf mrw mef nrw srw sr2 srf"),
  ...make("image", "magick", false, true, "eps a ai art b bgr bgra bgro brf cal cals cip cmyk cmyka epdf epi eps2 eps3 epsf epsi ept ept2 ept3 ftxt g g4 gray graya group4 info isobrl isobrl6 map mono o pal pcl ps ps2 ps3 r rgb rgba rgbo sparse-color strimg ubrl ubrl6 uil uyvy ycbcr ycbcra yuv"),
  ...make("image", "ffmpeg", true, true, "gif webp apng avif"),
  ...make("image", "ffmpeg", true, false, "jxl"),
  ...make("audio", "ffmpeg", true, true, "mp3 wav flac ogg oga opus aac alac m4a wma ac3 aiff aifc aif mp2 au m4b voc tta"),
  ...make("audio", "ffmpeg", true, false, "qoa mogg caf mp1 mpc dsd dsf dff mqa amr ape"),
  ...make("audio", "midi", true, true, "mid midi kar"),
  ...make("audio", "midi", true, false, "rmi xmf mxmf"),
  ...make("audio", "soundfont", true, true, "sf2 dls"),
  ...make("audio", "soundfont", true, false, "sf3 sfogg"),
  ...make("video", "ffmpeg", true, true, "mp4 m4v mkv webm mov f4v 3gp 3g2 mts m2ts ts avi wmv mpg mpeg flv vob mxf ogv ogx gxf h264 divx swf amv asf nut ivf y4m"),
  ...make("video", "ffmpeg", true, false, "rm rmvb mpd"),
  ...make("document", "pandoc", true, true, "docx md html json rst epub odt docbook ipynb typ opml org fb2 tex man jats"),
  ...make("document", "pandoc", true, false, "rtf csv tsv"),
  ...make("document", "pandoc", false, true, "adoc"),
];

import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
import Home from "./pages/Home";
import FlappyBird from "./games/FlappyBird/FlappyBird";
import BlockBlast from "./games/BlockBlast/BlockBlast";
import Monopoly from "./games/Monopoly/Monopoly";

function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/flappy-bird" element={<FlappyBird />} />
        <Route path="/block-blast" element={<BlockBlast />} />
        <Route path="/monopoly" element={<Monopoly />} />
      </Routes>
    </Router>
  );
}

export default App;

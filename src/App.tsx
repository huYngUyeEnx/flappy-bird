import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
import Home from "./pages/Home";
import FlappyBird from "./games/FlappyBird/FlappyBird";
import BlockBlast from "./games/BlockBlast/BlockBlast";
import Monopoly from "./games/Monopoly/Monopoly";
import StreetDuel3D from "./games/StreetDuel3D/StreetDuel3D";
import Chess from "./games/Chess/Chess";
import MistyRidge from "./games/MistyRidge/MistyRidge";
import BeastRush from "./games/BeastRush/BeastRush";

function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/flappy-bird" element={<FlappyBird />} />
        <Route path="/block-blast" element={<BlockBlast />} />
        <Route path="/monopoly" element={<Monopoly />} />
        <Route path="/street-duel" element={<StreetDuel3D />} />
        <Route path="/chess" element={<Chess />} />
        <Route path="/misty-ridge" element={<MistyRidge />} />
        <Route path="/beast-rush" element={<BeastRush />} />
      </Routes>
    </Router>
  );
}

export default App;
